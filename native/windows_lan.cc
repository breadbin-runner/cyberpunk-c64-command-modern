// Called only for a paired Ultimate. Resolve one directly connected IPv4 peer.
// A short-lived child keeps blocking IP Helper calls off the UDP event loop.
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <netioapi.h>
#include <cstdio>

static int resolve(const char *local, const char *remote) {
  SOCKADDR_INET src{}, dst{}, chosen{};
  src.si_family = dst.si_family = AF_INET;
  if (InetPtonA(AF_INET, local, &src.Ipv4.sin_addr) != 1 ||
      InetPtonA(AF_INET, remote, &dst.Ipv4.sin_addr) != 1 ||
      src.Ipv4.sin_addr.s_addr == dst.Ipv4.sin_addr.s_addr) return 2;
  MIB_IPFORWARD_ROW2 route{};
  DWORD index = 0;
  if (GetBestInterfaceEx(reinterpret_cast<SOCKADDR *>(&dst), &index) != NO_ERROR || !index ||
      GetBestRoute2(nullptr, index, &src, &dst, 0, &route, &chosen) != NO_ERROR ||
      chosen.si_family != AF_INET || chosen.Ipv4.sin_addr.s_addr != src.Ipv4.sin_addr.s_addr ||
      route.Loopback || route.InterfaceIndex != index ||
      (route.NextHop.si_family != AF_INET && route.NextHop.si_family != AF_UNSPEC) ||
      route.NextHop.Ipv4.sin_addr.s_addr != INADDR_ANY) return 3;
  MIB_IPNET_ROW2 row{};
  row.Address = dst;
  row.InterfaceIndex = route.InterfaceIndex;
  if (ResolveIpNetEntry2(&row, &src) != NO_ERROR ||
      row.InterfaceIndex != route.InterfaceIndex || row.Address.si_family != AF_INET ||
      row.Address.Ipv4.sin_addr.s_addr != dst.Ipv4.sin_addr.s_addr ||
      row.PhysicalAddressLength != 6 || (row.PhysicalAddress[0] & 1)) return 4;
  for (int i = 0; i < 6; ++i)
    std::printf("%02x%s", static_cast<unsigned>(row.PhysicalAddress[i]), i == 5 ? "\n" : ":");
  return 0;
}
int main(int argc, char **argv) {
  WSADATA data{};
  if (argc != 3 || WSAStartup(MAKEWORD(2, 2), &data)) return 1;
  const int result = resolve(argv[1], argv[2]);
  WSACleanup();
  return result;
}
