package kunzai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/bejix/upstream-ops/backend/connector"
	"github.com/go-resty/resty/v2"
)

func init() {
	connector.Register(connector.TypeKunzai, func() connector.Connector { return New() })
}

type Client struct {
	http *resty.Client
}

func New() *Client {
	c := resty.New().
		SetRedirectPolicy(resty.NoRedirectPolicy()).
		SetTransport(connector.PooledTransport()).
		SetTimeout(30*time.Second).
		SetHeader("User-Agent", "upstream-ops/0.1").
		SetHeader("Accept", "application/json")
	return &Client{http: c}
}

func (c *Client) SetProxy(proxyURL string) {
	if strings.TrimSpace(proxyURL) == "" {
		return
	}
	c.http.SetTransport(connector.ClonePooledTransport())
	c.http.SetProxy(proxyURL)
}

func (c *Client) SetHTTPConfig(cfg connector.HTTPConfig) {
	if cfg.Timeout > 0 {
		c.http.SetTimeout(cfg.Timeout)
	}
	if strings.TrimSpace(cfg.UserAgent) != "" {
		c.http.SetHeader("User-Agent", cfg.UserAgent)
	}
}

func (c *Client) GetTurnstileSiteKey(context.Context, *connector.Channel) (string, error) {
	return "", nil
}
func (c *Client) Login(context.Context, *connector.Channel) (*connector.AuthSession, error) {
	return nil, unsupported("账号登录，请使用 API Key")
}
func (c *Client) GetBalance(context.Context, *connector.Channel, *connector.AuthSession) (*connector.BalanceResult, error) {
	return nil, unsupported("余额查询")
}
func (c *Client) GetCosts(context.Context, *connector.Channel, *connector.AuthSession) (*connector.CostResult, error) {
	return nil, unsupported("账单查询")
}
func (c *Client) GetRates(context.Context, *connector.Channel, *connector.AuthSession) (connector.RateCollection, error) {
	return connector.RateCollection{}, unsupported("分组倍率查询")
}

func (c *Client) CheckAuth(ctx context.Context, ch *connector.Channel, session *connector.AuthSession) error {
	_, err := c.GetModelPlaza(ctx, ch, session)
	return err
}

func (c *Client) GetModelPlaza(ctx context.Context, ch *connector.Channel, session *connector.AuthSession) (*connector.ModelPlazaResult, error) {
	if session == nil || strings.TrimSpace(session.APIKey) == "" {
		return nil, errors.New("昆仔 AI 需要开放 API Key")
	}
	site := strings.TrimRight(strings.TrimSpace(ch.SiteURL), "/")
	switch site {
	case "https://kunzai.lk666.ai", "https://kunzai.lk666.ai/api/wode":
		site = "https://api.lk888.ai"
	case "https://api.lk888.ai", "https://api.lk666.ai":
	default:
		return nil, errors.New("昆仔 AI 请填写 https://api.lk888.ai 或 https://api.lk666.ai")
	}
	resp, err := c.http.R().SetContext(ctx).SetAuthToken(strings.TrimSpace(session.APIKey)).Get(site + "/v1/models")
	if err != nil {
		return nil, fmt.Errorf("昆仔模型目录请求失败：%w", err)
	}
	if resp.StatusCode() != http.StatusOK {
		return nil, connector.HTTPStatusError(resp.StatusCode(), nil)
	}
	return parseModels(resp.Body())
}

func parseModels(body []byte) (*connector.ModelPlazaResult, error) {
	var listing struct {
		Data []struct {
			ID          string
			Owner       string `json:"owned_by"`
			Description string
		}
		Error   any
		HasMore bool `json:"has_more"`
		Next    any
	}
	if json.Unmarshal(body, &listing) != nil || listing.Error != nil || len(listing.Data) == 0 || listing.HasMore || listing.Next != nil {
		return nil, errors.New("昆仔返回的模型清单为空或不完整，已保留原目录")
	}
	out := &connector.ModelPlazaResult{Complete: true}
	seen := map[string]bool{}
	for _, model := range listing.Data {
		name := strings.TrimSpace(model.ID)
		if name == "" || seen[name] {
			return nil, errors.New("昆仔模型 ID 缺失或重复，已保留原目录")
		}
		seen[name] = true
		out.Items = append(out.Items, connector.ModelPlazaModel{Name: name, Platform: "kunzai", Vendor: model.Owner, Description: model.Description, BillingMode: "unknown", Pricing: map[string]any{"available": false}, Raw: map[string]any{"id": name, "owned_by": model.Owner}})
	}
	out.Models = len(out.Items)
	return out, nil
}

func (c *Client) GetAnnouncements(context.Context, *connector.Channel, *connector.AuthSession) ([]connector.AnnouncementResult, error) {
	return nil, nil
}

func unsupported(what string) error {
	return fmt.Errorf("昆仔 AI 暂不支持%s", what)
}

func (c *Client) RedeemCode(context.Context, *connector.Channel, *connector.AuthSession, string) (*connector.RedeemResult, error) {
	return nil, unsupported("在线兑换")
}

func (c *Client) GetRechargeInfo(context.Context, *connector.Channel, *connector.AuthSession) (*connector.RechargeInfo, error) {
	return nil, unsupported("读取充值配置")
}

func (c *Client) CreateRecharge(context.Context, *connector.Channel, *connector.AuthSession, connector.RechargeRequest) (*connector.RechargeLaunch, error) {
	return nil, unsupported("在线充值")
}

func (c *Client) GetSubscriptionInfo(context.Context, *connector.Channel, *connector.AuthSession) (*connector.SubscriptionInfo, error) {
	return nil, unsupported("订阅套餐")
}

func (c *Client) CreateSubscription(context.Context, *connector.Channel, *connector.AuthSession, connector.SubscriptionRequest) (*connector.SubscriptionLaunch, error) {
	return nil, unsupported("订阅购买")
}

func (c *Client) GetSubscriptionUsage(context.Context, *connector.Channel, *connector.AuthSession) (*connector.SubscriptionUsageInfo, error) {
	return nil, unsupported("订阅用量")
}

func (c *Client) ListAPIKeys(context.Context, *connector.Channel, *connector.AuthSession, connector.APIKeyQuery) (*connector.APIKeyPage, error) {
	return nil, unsupported("令牌列表")
}

func (c *Client) ListAPIKeyGroups(context.Context, *connector.Channel, *connector.AuthSession) ([]connector.APIKeyGroup, error) {
	return nil, unsupported("令牌分组")
}

func (c *Client) CreateAPIKey(context.Context, *connector.Channel, *connector.AuthSession, connector.APIKeyCreateRequest) (*connector.APIKey, error) {
	return nil, unsupported("创建令牌")
}

func (c *Client) UpdateAPIKey(context.Context, *connector.Channel, *connector.AuthSession, int64, connector.APIKeyUpdateRequest) (*connector.APIKey, error) {
	return nil, unsupported("修改令牌")
}

func (c *Client) DeleteAPIKey(context.Context, *connector.Channel, *connector.AuthSession, int64) error {
	return unsupported("删除令牌")
}

func (c *Client) RevealAPIKey(context.Context, *connector.Channel, *connector.AuthSession, int64) (string, error) {
	return "", unsupported("查看令牌明文")
}
