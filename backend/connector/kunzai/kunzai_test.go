package kunzai

import (
	"context"
	"github.com/bejix/upstream-ops/backend/connector"
	"io"
	"net/http"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (send transport) RoundTrip(req *http.Request) (*http.Response, error) { return send(req) }
func TestDirectory(t *testing.T) {
	client := New()
	ch := &connector.Channel{SiteURL: "https://kunzai.lk666.ai"}
	session := &connector.AuthSession{APIKey: "example"}
	redirect := false
	calls := 0
	client.http.SetTransport(transport(func(req *http.Request) (*http.Response, error) {
		calls++
		if req.Method != "GET" || req.URL.String() != "https://api.lk888.ai/v1/models" || req.Header.Get("Authorization") != "Bearer example" {
			t.Fatal("invalid target or headers")
		}
		if redirect {
			return &http.Response{StatusCode: 302, Header: http.Header{"Location": {"https://example.org"}}, Body: http.NoBody}, nil
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"data":[{"id":"suno","owned_by":"vendor"}]}`))}, nil
	}))
	out, err := client.GetModelPlaza(context.Background(), ch, session)
	if err != nil || !out.Complete || out.Models != 1 || out.Items[0].Vendor != "vendor" || out.Items[0].BillingMode != "unknown" {
		t.Fatalf("unexpected directory %v %v", out, err)
	}
	redirect = true
	if client.CheckAuth(context.Background(), ch, session) == nil {
		t.Fatal("accepted redirect")
	}
	ch.SiteURL = "https://api.lk888.ai.example.org"
	if client.CheckAuth(context.Background(), ch, session) == nil || calls != 2 {
		t.Fatal("untrusted target")
	}
}
func TestInvalidDirectory(t *testing.T) {
	for _, data := range []string{`<html>`, `{"data":[]}`, `{"data":[{}]}`, `{"data":[{"id":"a"}],"has_more":true}`, `{"data":[{"id":"a"},{"id":"a"}]}`} {
		if _, err := parseModels([]byte(data)); err == nil {
			t.Fatal("accepted incomplete response")
		}
	}
}
