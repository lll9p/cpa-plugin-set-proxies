package plugin

import (
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"

	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi"
	wire "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

func TestRequiredRegistrationMetadata(t *testing.T) {
	b := testBackend(t, nil)
	raw, err := b.handle("plugin.register", []byte(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	var envelope struct {
		OK     bool `json:"ok"`
		Result struct {
			Schema   uint32                     `json:"schema_version"`
			Metadata map[string]json.RawMessage `json:"metadata"`
		} `json:"result"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil || !envelope.OK || envelope.Result.Schema != pluginabi.SchemaVersion {
		t.Fatalf("invalid registration: %s", raw)
	}
	for name, want := range map[string]string{
		"Name":             "cpa-plugin-set-proxies",
		"Version":          pluginVersion,
		"Author":           "lll9p",
		"GitHubRepository": "https://github.com/lll9p/cpa-plugin-set-proxies",
		"Logo":             pluginLogo,
	} {
		var value string
		if err := json.Unmarshal(envelope.Result.Metadata[name], &value); err != nil || value != want {
			t.Fatalf("metadata %s = %q, want %q (decode error: %v)", name, value, want, err)
		}
	}
	if !strings.HasPrefix(pluginLogo, "data:image/svg+xml;base64,") {
		t.Fatalf("unexpected logo prefix: %q", pluginLogo)
	}
	svg, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(pluginLogo, "data:image/svg+xml;base64,"))
	if err != nil || !strings.Contains(string(svg), "<svg") || !strings.Contains(string(svg), "</svg>") {
		t.Fatalf("invalid inline svg logo: %v", err)
	}
}

func TestABIV2HostClientRoundTrip(t *testing.T) {
	b := testBackend(t, nil)
	invoke := func(f *wire.Frame, consume func(*wire.Frame) error) error {
		switch f.Key.Name() {
		case pluginabi.MethodHostAuthList:
			reply, err := wire.Encode(f.Key, wire.Success, struct {
				Files []pluginapi.HostAuthFileEntry `json:"files"`
			}{
				Files: []pluginapi.HostAuthFileEntry{{Name: "a.json", AuthIndex: "a", Path: "/auth/a.json"}},
			})
			if err != nil {
				return err
			}
			return consume(reply)
		case pluginabi.MethodHostAuthGet:
			var req pluginapi.HostAuthGetRequest
			if err := wire.Decode(f, &req); err != nil {
				return err
			}
			if req.AuthIndex != "a" {
				t.Fatalf("unexpected auth_index: %q", req.AuthIndex)
			}
			reply, err := wire.Encode(f.Key, wire.Success, pluginapi.HostAuthGetResponse{
				AuthIndex: "a",
				Name:      "a.json",
				Path:      "/auth/a.json",
				JSON:      json.RawMessage(`{"proxy_url":"","token":"keep"}`),
			})
			if err != nil {
				return err
			}
			return consume(reply)
		default:
			t.Fatalf("unexpected host method %s", f.Key.Name())
			return nil
		}
	}
	regFrame, err := wire.Encode(wire.Key{Direction: wire.Plugin, ID: 1}, wire.Request, map[string]any{})
	if err != nil {
		t.Fatal(err)
	}
	_, err = wire.Handle(regFrame, invoke, func(call *wire.Call) (*wire.Result, error) {
		b.mu.Lock()
		b.host = hostClientAdapter(call.HostClient())
		b.mu.Unlock()
		return b.handleV2(call)
	})
	if err != nil {
		t.Fatal(err)
	}
	scan(t, b)
	if b.s.Phase != "ready" || len(b.assignments) != 1 || b.assignments[0].Name != "a.json" {
		t.Fatalf("v2 host round-trip scan failed: %+v", b.s)
	}
}

func TestNoLegacyConfigurationImport(t *testing.T) {
	t.Setenv("WEBSHARE_URL", "https://env.invalid/secret")
	b := testBackend(t, []any{""})
	b.cfg = config{Excludes: []string{}}
	if err := writeSettings(b.settingsPath, b.cfg); err != nil {
		t.Fatal(err)
	}
	p, _ := json.Marshal(map[string]any{"config_yaml": []byte("webshare_url: https://legacy.invalid/secret\nexcludes: [a.json]\n")})
	b.handle("plugin.register", p)
	if b.s.Configured || b.cfg.Key != "" || len(b.cfg.Excludes) != 0 {
		t.Fatal("legacy configuration imported")
	}
	resp := b.start()
	if resp.StatusCode != 400 {
		t.Fatal("environment URL used instead of saved settings")
	}
}
