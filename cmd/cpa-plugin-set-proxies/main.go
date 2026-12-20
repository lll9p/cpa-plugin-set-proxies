package main

import "C"

import (
	"unsafe"

	"cpa-plugin-set-proxies/internal/plugin"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2/native"
)

func main() {}

//export cliproxy_plugin_init_v2
func cliproxy_plugin_init_v2(host, api unsafe.Pointer) C.int {
	return C.int(native.Init(host, api, plugin.HandleV2, plugin.Quiesce))
}
