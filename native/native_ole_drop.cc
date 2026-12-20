#ifndef _WIN32
#error This reference requires native Windows.
#endif
// Keep Unicode local to this source. node-gyp's win_delay_load_hook.cc uses
// narrow GetModuleHandle arguments and must not inherit these definitions.
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <node_api.h>
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <wrl/client.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cwctype>
#include <filesystem>
#include <memory>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

using Microsoft::WRL::ComPtr;
namespace fs=std::filesystem;
namespace {
constexpr size_t kMaxFiles=4, kMaxBytes=1200000;
struct File { std::wstring name; std::vector<unsigned char> bytes; };
struct Event { std::string type,stage,message; HRESULT hr=S_OK; HWND hwnd=nullptr; std::vector<File> files; };
struct Patch { void** slot; void* previous; bool delayed; };
class DropProxy;
using RegisterFn=HRESULT (WINAPI*)(HWND,LPDROPTARGET);
RegisterFn realRegister=nullptr;
napi_threadsafe_function callback=nullptr;
std::vector<Patch> patches;
std::unordered_map<HWND,DropProxy*> proxies;
DWORD uiThread=0;
uint32_t registrations=0;
bool installed=false,stopping=false;
HWND rootWindow=nullptr;
struct Bounds { double x=0,y=0,width=0,height=0,viewportWidth=0,viewportHeight=0; } bounds;
fs::path outputRoot;

std::string Utf8(const std::wstring& value){
  if(value.empty())return {};
  int size=WideCharToMultiByte(CP_UTF8,0,value.data(),static_cast<int>(value.size()),nullptr,0,nullptr,nullptr);
  std::string result(size,'\0');WideCharToMultiByte(CP_UTF8,0,value.data(),static_cast<int>(value.size()),result.data(),size,nullptr,nullptr);return result;
}
std::wstring Wide(const std::string& value){
  if(value.empty())return {};
  int size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0);
  if(!size)throw std::runtime_error("Invalid UTF-8 path.");
  std::wstring result(size,L'\0');MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),result.data(),size);return result;
}
std::string Handle(HWND hwnd){char text[32];sprintf_s(text,"0x%llx",static_cast<unsigned long long>(reinterpret_cast<uintptr_t>(hwnd)));return text;}
void Check(napi_status status){if(status!=napi_ok)throw std::runtime_error("Node-API call failed.");}
void Prop(napi_env env,napi_value object,const char* name,napi_value value){Check(napi_set_named_property(env,object,name,value));}
napi_value Text(napi_env env,const std::string& value){napi_value result;Check(napi_create_string_utf8(env,value.data(),value.size(),&result));return result;}
napi_value Number(napi_env env,double value){napi_value result;Check(napi_create_double(env,value,&result));return result;}

void CallJs(napi_env env,napi_value jsCallback,void*,void* data){
  std::unique_ptr<Event> event(static_cast<Event*>(data));
  if(!env||!jsCallback)return;
  try{
    napi_value object;Check(napi_create_object(env,&object));
    Prop(env,object,"type",Text(env,event->type));Prop(env,object,"stage",Text(env,event->stage));
    Prop(env,object,"message",Text(env,event->message));Prop(env,object,"hwnd",Text(env,Handle(event->hwnd)));
    Prop(env,object,"hresult",Number(env,static_cast<uint32_t>(event->hr)));
    char hex[16];sprintf_s(hex,"0x%08x",static_cast<unsigned int>(event->hr));
    Prop(env,object,"hresultHex",Text(env,hex));
    if(!event->files.empty()){
      napi_value array;Check(napi_create_array_with_length(env,event->files.size(),&array));
      for(size_t i=0;i<event->files.size();++i){
        napi_value file,buffer;Check(napi_create_object(env,&file));
        Prop(env,file,"name",Text(env,Utf8(event->files[i].name)));
        Check(napi_create_buffer_copy(env,event->files[i].bytes.size(),event->files[i].bytes.data(),nullptr,&buffer));
        Prop(env,file,"bytes",buffer);Check(napi_set_element(env,array,static_cast<uint32_t>(i),file));
      }
      Prop(env,object,"files",array);
    }
    napi_value receiver,unused;Check(napi_get_undefined(env,&receiver));
    napi_call_function(env,receiver,jsCallback,1,&object,&unused);
  }catch(...){/* Do not unwind a C++ exception through Node or OLE. */}
}
void Emit(std::string type,std::string stage,std::string message="",HWND hwnd=nullptr,HRESULT hr=S_OK)noexcept{
  try{
    if(!callback||stopping)return;
    auto event=std::make_unique<Event>();event->type=std::move(type);event->stage=std::move(stage);event->message=std::move(message);event->hwnd=hwnd;event->hr=hr;
    if(napi_call_threadsafe_function(callback,event.get(),napi_tsfn_nonblocking)==napi_ok)event.release();
  }catch(...){}
}
bool EmitFiles(std::vector<File> files,HWND hwnd){
  auto event=std::make_unique<Event>();event->type="files";event->stage="read-bytes";event->hwnd=hwnd;event->files=std::move(files);
  if(callback&&!stopping&&napi_call_threadsafe_function(callback,event.get(),napi_tsfn_nonblocking)==napi_ok){event.release();return true;}
  return false;
}
bool HasShellItems(IDataObject* data){
  if(!data)return false;
  FORMATETC format={static_cast<CLIPFORMAT>(RegisterClipboardFormatW(CFSTR_SHELLIDLIST)),nullptr,DVASPECT_CONTENT,-1,TYMED_HGLOBAL};
  return data->QueryGetData(&format)==S_OK;
}
std::string Formats(IDataObject* data){
  ComPtr<IEnumFORMATETC> items;if(!data||FAILED(data->EnumFormatEtc(DATADIR_GET,&items)))return "unavailable";
  FORMATETC format;ULONG count;std::string result;size_t limit=0;
  while(items->Next(1,&format,&count)==S_OK&&limit++<32){
    wchar_t name[256]={};GetClipboardFormatNameW(format.cfFormat,name,255);
    if(!result.empty())result+=", ";result+=name[0]?Utf8(name):std::to_string(format.cfFormat);
    if(format.ptd)CoTaskMemFree(format.ptd);
  }return result;
}
bool InTarget(HWND hwnd,POINTL position){
  if(stopping||!rootWindow||!IsWindow(rootWindow)||bounds.viewportWidth<=0||bounds.viewportHeight<=0)return false;
  if(hwnd!=rootWindow&&!IsChild(rootWindow,hwnd))return false;
  RECT client;POINT point={position.x,position.y};
  if(!GetClientRect(rootWindow,&client)||!ScreenToClient(rootWindow,&point))return false;
  double sx=(client.right-client.left)/bounds.viewportWidth,sy=(client.bottom-client.top)/bounds.viewportHeight;
  return point.x>=bounds.x*sx&&point.x<(bounds.x+bounds.width)*sx&&point.y>=bounds.y*sy&&point.y<(bounds.y+bounds.height)*sy;
}

HRESULT CopyShell(IDataObject* data,fs::path& folder){
  GUID id;HRESULT hr=CoCreateGuid(&id);if(FAILED(hr))return hr;
  wchar_t name[48];StringFromGUID2(id,name,48);folder=outputRoot/name;
  fs::create_directories(folder);
  ComPtr<IShellItem> destination;
  hr=SHCreateItemFromParsingName(folder.c_str(),nullptr,IID_PPV_ARGS(&destination));if(FAILED(hr))return hr;
  ComPtr<IFileOperation> operation;
  hr=CoCreateInstance(CLSID_FileOperation,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&operation));if(FAILED(hr))return hr;
  hr=operation->SetOperationFlags(FOF_NO_UI);if(FAILED(hr))return hr;
  hr=operation->SetOwnerWindow(rootWindow);if(FAILED(hr))return hr;
  hr=operation->CopyItems(data,destination.Get());if(FAILED(hr))return hr;
  hr=operation->PerformOperations();if(FAILED(hr))return hr;
  BOOL aborted=FALSE;hr=operation->GetAnyOperationsAborted(&aborted);
  return FAILED(hr)?hr:aborted?HRESULT_FROM_WIN32(ERROR_CANCELLED):S_OK;
}
void ReadDirectory(const fs::path& directory,std::vector<File>& files,size_t depth=0){
  if(depth>4)throw std::runtime_error("Too many archive folder levels.");
  for(const auto& entry:fs::directory_iterator(directory)){
    DWORD attributes=GetFileAttributesW(entry.path().c_str());
    if(attributes==INVALID_FILE_ATTRIBUTES||(attributes&FILE_ATTRIBUTE_REPARSE_POINT))throw std::runtime_error("Invalid copied item or link.");
    if(entry.is_directory()){ReadDirectory(entry.path(),files,depth+1);continue;}
    std::wstring extension=entry.path().extension().wstring();
    std::transform(extension.begin(),extension.end(),extension.begin(),[](wchar_t c){return static_cast<wchar_t>(std::towlower(c));});
    if(extension!=L".d64"&&extension!=L".d71"&&extension!=L".d81"&&extension!=L".ue2")throw std::runtime_error("Select D64, D71, D81 or UE2 files.");
    const auto size=entry.file_size();if(!size||size>(extension==L".ue2"?32*1024*1024:kMaxBytes)||files.size()>=kMaxFiles)throw std::runtime_error("At most four nonempty files: disks up to 1.2 MB, firmware up to 32 MB.");
    File file;file.name=entry.path().filename().wstring();file.bytes.resize(static_cast<size_t>(size));
    HANDLE handle=CreateFileW(entry.path().c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(handle==INVALID_HANDLE_VALUE)throw std::runtime_error("Cannot open copied disk file.");
    size_t offset=0;bool valid=true;
    while(offset<file.bytes.size()){
      DWORD got=0;
      if(!ReadFile(handle,file.bytes.data()+offset,static_cast<DWORD>(file.bytes.size()-offset),&got,nullptr)||!got){valid=false;break;}
      offset+=got;
    }CloseHandle(handle);if(!valid)throw std::runtime_error("Copied disk file could not be read completely.");
    files.push_back(std::move(file));
  }
}

class DropProxy final:public IDropTarget {
  LONG refs_=1;HWND hwnd_;ComPtr<IDropTarget> original_;ComPtr<IDataObject> data_;
  DWORD allowed_=0;bool shell_=false,inside_=false;
public:
  DropProxy(HWND hwnd,IDropTarget* original):hwnd_(hwnd),original_(original){}
  ~DropProxy(){auto it=proxies.find(hwnd_);if(it!=proxies.end()&&it->second==this)proxies.erase(it);}
  IDropTarget* Original(){return original_.Get();}
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid,void** object)override{
    if(!object)return E_POINTER;*object=nullptr;
    if(iid!=IID_IUnknown&&iid!=IID_IDropTarget)return E_NOINTERFACE;
    *object=static_cast<IDropTarget*>(this);AddRef();return S_OK;
  }
  ULONG STDMETHODCALLTYPE AddRef()override{return static_cast<ULONG>(InterlockedIncrement(&refs_));}
  ULONG STDMETHODCALLTYPE Release()override{LONG result=InterlockedDecrement(&refs_);if(!result)delete this;return static_cast<ULONG>(result);}
  HRESULT STDMETHODCALLTYPE DragEnter(IDataObject* data,DWORD keys,POINTL point,DWORD* effect)override{
    if(!effect)return E_POINTER;
    try{
      data_=data;allowed_=*effect;shell_=HasShellItems(data);inside_=InTarget(hwnd_,point);
      Emit("native-drag-enter","ole",Formats(data),hwnd_);
      HRESULT hr=original_->DragEnter(data,keys,point,effect);
      if(shell_&&inside_&&(allowed_&DROPEFFECT_COPY)){*effect=DROPEFFECT_COPY;return S_OK;}
      return hr;
    }catch(...){*effect=DROPEFFECT_NONE;return E_FAIL;}
  }
  HRESULT STDMETHODCALLTYPE DragOver(DWORD keys,POINTL point,DWORD* effect)override{
    if(!effect)return E_POINTER;
    HRESULT hr=original_->DragOver(keys,point,effect);
    bool inside=InTarget(hwnd_,point);
    if(inside!=inside_){inside_=inside;Emit(inside?"native-target-enter":"native-target-leave","hit-test","",hwnd_);}
    if(shell_&&inside&&(allowed_&DROPEFFECT_COPY)){*effect=DROPEFFECT_COPY;return S_OK;}
    return hr;
  }
  HRESULT STDMETHODCALLTYPE DragLeave()override{
    data_.Reset();shell_=false;inside_=false;return original_->DragLeave();
  }
  HRESULT STDMETHODCALLTYPE Drop(IDataObject* data,DWORD keys,POINTL point,DWORD* effect)override{
    if(!effect)return E_POINTER;
    bool intercept=shell_&&InTarget(hwnd_,point)&&(allowed_&DROPEFFECT_COPY);
    if(!intercept){HRESULT hr=original_->Drop(data,keys,point,effect);data_.Reset();return hr;}
    // Chromium received DragEnter/DragOver; finish that sequence without asking
    // Chromium to import the same virtual file a second time.
    original_->DragLeave();*effect=DROPEFFECT_NONE;
    fs::path folder;
    try{
      Emit("native-drop","ole","Shell IDList Array",hwnd_);
      Emit("shell-copy-start","copy","",hwnd_);
      HRESULT hr=CopyShell(data,folder);
      Emit("shell-copy-done","copy","",hwnd_,hr);
      if(FAILED(hr)){Emit("error","shell-copy","IFileOperation failed.",hwnd_,hr);}
      else{
        std::vector<File> files;ReadDirectory(folder,files);
        if(files.empty())throw std::runtime_error("Windows copied no supported disk file.");
        if(!EmitFiles(std::move(files),hwnd_))throw std::runtime_error("Cannot deliver disk bytes to the Electron callback.");
        *effect=DROPEFFECT_COPY;
      }
    }catch(const std::exception& error){Emit("error","read-bytes",error.what(),hwnd_,E_FAIL);}
    catch(...){Emit("error","drop","Unexpected native error.",hwnd_,E_FAIL);}
    if(!folder.empty()){std::error_code ignored;fs::remove_all(folder,ignored);}
    data_.Reset();shell_=false;inside_=false;return S_OK;
  }
};

HRESULT WINAPI RegisterProxy(HWND hwnd,LPDROPTARGET original){
  if(stopping||!original)return realRegister(hwnd,original);
  if(GetCurrentThreadId()!=uiThread){
    Emit("registration-other-thread","RegisterDragDrop","Not intercepted outside the receiver UI thread.",hwnd);
    return realRegister(hwnd,original);
  }
  DropProxy* proxy=nullptr;
  bool registered=false;
  try{
    proxy=new DropProxy(hwnd,original);HRESULT hr=realRegister(hwnd,proxy);
    registered=SUCCEEDED(hr);
    if(SUCCEEDED(hr)){proxies[hwnd]=proxy;++registrations;}
    Emit("registered","RegisterDragDrop","thread="+std::to_string(GetCurrentThreadId()),hwnd,hr);
    proxy->Release();return hr;
  }catch(...){if(registered)RevokeDragDrop(hwnd);if(proxy)proxy->Release();return E_OUTOFMEMORY;}
}

bool ReplacePointer(void** slot,void* value,void** previous=nullptr){
  DWORD protection;if(!VirtualProtect(slot,sizeof(void*),PAGE_READWRITE,&protection))return false;
  void* old=InterlockedExchangePointer(reinterpret_cast<void* volatile*>(slot),value);
  DWORD ignored;VirtualProtect(slot,sizeof(void*),protection,&ignored);
  if(previous)*previous=old;return true;
}
void PatchSlot(void** slot,bool delayed){
  patches.push_back({slot,*slot,delayed});
  void* previous=nullptr;
  if(!ReplacePointer(slot,reinterpret_cast<void*>(&RegisterProxy),&previous)){
    patches.pop_back();throw std::runtime_error("Cannot update Electron import slot.");
  }
  patches.back().previous=previous;
}
void PatchImports(){
  auto base=reinterpret_cast<unsigned char*>(GetModuleHandleW(nullptr));
  auto dos=reinterpret_cast<IMAGE_DOS_HEADER*>(base);
  if(dos->e_magic!=IMAGE_DOS_SIGNATURE)throw std::runtime_error("Invalid Electron DOS header.");
  auto nt=reinterpret_cast<IMAGE_NT_HEADERS*>(base+dos->e_lfanew);
  if(nt->Signature!=IMAGE_NT_SIGNATURE)throw std::runtime_error("Invalid Electron PE header.");
  auto imports=nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
  if(imports.VirtualAddress){
    auto desc=reinterpret_cast<IMAGE_IMPORT_DESCRIPTOR*>(base+imports.VirtualAddress);
    for(;desc->Name;++desc){
      if(!desc->OriginalFirstThunk)continue;
      auto names=reinterpret_cast<IMAGE_THUNK_DATA*>(base+desc->OriginalFirstThunk);
      auto slots=reinterpret_cast<IMAGE_THUNK_DATA*>(base+desc->FirstThunk);
      for(size_t i=0;names[i].u1.AddressOfData;++i){
        if(IMAGE_SNAP_BY_ORDINAL(names[i].u1.Ordinal))continue;
        auto name=reinterpret_cast<IMAGE_IMPORT_BY_NAME*>(base+names[i].u1.AddressOfData);
        if(std::strcmp(reinterpret_cast<const char*>(name->Name),"RegisterDragDrop")==0)
          PatchSlot(reinterpret_cast<void**>(&slots[i].u1.Function),false);
      }
    }
  }
  struct Delay { DWORD attributes,name,module,iat,intTable,bound,unload,timestamp; };
  auto delayed=nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_DELAY_IMPORT];
  if(delayed.VirtualAddress){
    auto desc=reinterpret_cast<Delay*>(base+delayed.VirtualAddress);
    for(;desc->name;++desc){
      if(!(desc->attributes&1))throw std::runtime_error("Unsupported legacy delay-import descriptor.");
      if(!desc->intTable||!desc->iat)throw std::runtime_error("Missing delay-import name or address table.");
      auto names=reinterpret_cast<IMAGE_THUNK_DATA*>(base+desc->intTable);
      auto slots=reinterpret_cast<IMAGE_THUNK_DATA*>(base+desc->iat);
      for(size_t i=0;names[i].u1.AddressOfData;++i){
        if(IMAGE_SNAP_BY_ORDINAL(names[i].u1.Ordinal))continue;
        auto name=reinterpret_cast<IMAGE_IMPORT_BY_NAME*>(base+names[i].u1.AddressOfData);
        if(std::strcmp(reinterpret_cast<const char*>(name->Name),"RegisterDragDrop")==0)
          PatchSlot(reinterpret_cast<void**>(&slots[i].u1.Function),true);
      }
    }
  }
  if(patches.empty())throw std::runtime_error("Electron imports no patchable RegisterDragDrop entry. No takeover installed.");
}

void Shutdown(){
  if(!installed&&patches.empty()&&!callback)return;
  stopping=true;rootWindow=nullptr;bounds={};
  for(auto& patch:patches){
    if(*patch.slot==reinterpret_cast<void*>(&RegisterProxy))ReplacePointer(patch.slot,patch.previous);
  }patches.clear();
  std::vector<std::pair<HWND,DropProxy*>> retained;
  for(auto& item:proxies){item.second->AddRef();retained.push_back(item);}
  for(auto& item:retained){
    ComPtr<IDropTarget> original=item.second->Original();
    if(SUCCEEDED(RevokeDragDrop(item.first))&&IsWindow(item.first))realRegister(item.first,original.Get());
    item.second->Release();
  }
  installed=false;
  if(callback){auto old=callback;callback=nullptr;napi_release_threadsafe_function(old,napi_tsfn_abort);}
}
napi_value Status(napi_env env){
  napi_value value;Check(napi_create_object(env,&value));size_t live=0,delayed=0,covered=0;
  for(auto& patch:patches){if(*patch.slot==reinterpret_cast<void*>(&RegisterProxy))++live;if(patch.delayed)++delayed;}
  if(rootWindow)for(auto& item:proxies)if(item.first==rootWindow||IsChild(rootWindow,item.first))++covered;
  Prop(env,value,"patches",Number(env,patches.size()));Prop(env,value,"livePatches",Number(env,live));
  Prop(env,value,"delayPatches",Number(env,delayed));Prop(env,value,"registrations",Number(env,registrations));
  Prop(env,value,"registeredWindows",Number(env,proxies.size()));Prop(env,value,"thread",Number(env,uiThread));
  Prop(env,value,"coveredWindows",Number(env,covered));
  Prop(env,value,"rootWindow",Text(env,Handle(rootWindow)));return value;
}
std::string GetString(napi_env env,napi_value value){
  size_t size=0;Check(napi_get_value_string_utf8(env,value,nullptr,0,&size));
  std::string text(size+1,'\0');Check(napi_get_value_string_utf8(env,value,text.data(),text.size(),&size));text.resize(size);return text;
}
double GetNumber(napi_env env,napi_value object,const char* name){
  napi_value value;Check(napi_get_named_property(env,object,name,&value));double result;Check(napi_get_value_double(env,value,&result));
  if(!std::isfinite(result))throw std::runtime_error("Invalid target geometry.");return result;
}
void CheckThread(){if(GetCurrentThreadId()!=uiThread)throw std::runtime_error("Native receiver must run on its original UI thread.");}
napi_value Install(napi_env env,napi_callback_info info){
  try{
    if(installed)throw std::runtime_error("Receiver already installed.");
    napi_value args[2];size_t count=2;Check(napi_get_cb_info(env,info,&count,args,nullptr,nullptr));
    if(count!=2)throw std::runtime_error("install(callback, outputDirectory) expected.");
    uiThread=GetCurrentThreadId();stopping=false;registrations=0;outputRoot=Wide(GetString(env,args[1]));
    if(!outputRoot.is_absolute())throw std::runtime_error("Output directory must be absolute.");fs::create_directories(outputRoot);
    napi_value label=Text(env,"Windows OLE callbacks");
    Check(napi_create_threadsafe_function(env,args[0],nullptr,label,256,1,nullptr,nullptr,nullptr,CallJs,&callback));
    Check(napi_unref_threadsafe_function(env,callback));
    HMODULE ole=LoadLibraryW(L"ole32.dll");if(!ole)throw std::runtime_error("Cannot load ole32.dll.");
    realRegister=reinterpret_cast<RegisterFn>(GetProcAddress(ole,"RegisterDragDrop"));
    if(!realRegister)throw std::runtime_error("Cannot resolve RegisterDragDrop.");
    PatchImports();installed=true;return Status(env);
  }catch(const std::exception& error){Shutdown();napi_throw_error(env,nullptr,error.what());return nullptr;}
}
napi_value SetTarget(napi_env env,napi_callback_info info){
  try{
    CheckThread();napi_value args[2];size_t count=2;Check(napi_get_cb_info(env,info,&count,args,nullptr,nullptr));
    if(count!=2)throw std::runtime_error("setTarget(windowHandle, bounds) expected.");
    bool buffer=false;Check(napi_is_buffer(env,args[0],&buffer));if(!buffer)throw std::runtime_error("Window handle must be a Buffer.");
    void* data;size_t size;Check(napi_get_buffer_info(env,args[0],&data,&size));
    if(size!=sizeof(HWND))throw std::runtime_error("Window handle size mismatch.");
    HWND hwnd;std::memcpy(&hwnd,data,sizeof(HWND));DWORD pid=0,thread=GetWindowThreadProcessId(hwnd,&pid);
    if(!IsWindow(hwnd)||pid!=GetCurrentProcessId()||thread!=uiThread)throw std::runtime_error("Target window does not belong to the receiver UI thread.");
    Bounds next;next.x=GetNumber(env,args[1],"x");next.y=GetNumber(env,args[1],"y");
    next.width=GetNumber(env,args[1],"width");next.height=GetNumber(env,args[1],"height");
    next.viewportWidth=GetNumber(env,args[1],"viewportWidth");next.viewportHeight=GetNumber(env,args[1],"viewportHeight");
    if(next.x<0||next.y<0||next.width<1||next.height<1||next.viewportWidth<1||next.viewportHeight<1||next.viewportWidth>16000||next.viewportHeight>16000)
      throw std::runtime_error("Target bounds are outside supported values.");
    rootWindow=hwnd;bounds=next;Emit("target-configured","geometry","HTML list bounds applied.",hwnd);return Status(env);
  }catch(const std::exception& error){napi_throw_error(env,nullptr,error.what());return nullptr;}
}
napi_value ClearTarget(napi_env env,napi_callback_info){rootWindow=nullptr;bounds={};napi_value result;napi_get_undefined(env,&result);return result;}
napi_value GetStatus(napi_env env,napi_callback_info){try{return Status(env);}catch(...){napi_throw_error(env,nullptr,"Cannot read native status.");return nullptr;}}
napi_value Stop(napi_env env,napi_callback_info){Shutdown();napi_value result;napi_get_undefined(env,&result);return result;}
void Cleanup(void*){Shutdown();}
napi_value Init(napi_env env,napi_value exports){
  napi_property_descriptor methods[]={
    {"install",nullptr,Install,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"setTarget",nullptr,SetTarget,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"clearTarget",nullptr,ClearTarget,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"status",nullptr,GetStatus,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"shutdown",nullptr,Stop,nullptr,nullptr,nullptr,napi_default,nullptr},
  };
  napi_define_properties(env,exports,sizeof(methods)/sizeof(methods[0]),methods);napi_add_env_cleanup_hook(env,Cleanup,nullptr);return exports;
}
} // namespace
NAPI_MODULE(NODE_GYP_MODULE_NAME,Init)
