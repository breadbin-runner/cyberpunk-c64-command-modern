{
  "targets": [{
    "target_name": "native_ole_drop",
    "sources": ["native_ole_drop.cc"],
    "defines": ["NAPI_VERSION=8", "NOMINMAX"],
    "conditions": [["OS=='win'", {
      "libraries": ["ole32.lib", "shell32.lib", "uuid.lib"],
      "msvs_settings": {"VCCLCompilerTool": {
        "AdditionalOptions": ["/EHsc"],
        "ExceptionHandling": 1
      }}
    }]]
  }, {
    "target_name": "c64-windows-lan",
    "type": "executable",
    "sources": ["windows_lan.cc"],
    "libraries": ["iphlpapi.lib", "ws2_32.lib"],
    "msvs_settings": {"VCLinkerTool": {"SubSystem": "1"}}
  }]
}
