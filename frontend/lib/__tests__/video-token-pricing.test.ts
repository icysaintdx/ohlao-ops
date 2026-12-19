import { describe, expect, it } from "vitest"

import {
  dimensionsFor,
  presetToQuote,
  pricingFromSource,
  quoteVideoTokenPrice,
  tokensPerSecondOf,
  OFFICIAL_PRESETS,
} from "@/lib/video-token-pricing"

const seedance26Row = {
  channelName: "newtoken",
  groupName: "sd-官转3.5折无480p",
  modelName: "doubao-seedance-2-6-261215",
  modelRatio: 35,
  pricingJson: JSON.stringify({
    group_desc: "只支持720&1080&4k(2.6无720p)",
    group_ratio: 0.35,
  }),
  rawJson: JSON.stringify({
    doubao_video_output_pricing: [
      {
        resolution: "720p",
        with_video_configured: true,
        with_video_ratio: 0.6,
        without_video_configured: true,
        without_video_ratio: 1,
      },
      {
        resolution: "1080p",
        with_video_configured: true,
        with_video_ratio: 0.6571428571428571,
        without_video_configured: true,
        without_video_ratio: 1.1,
      },
      {
        resolution: "4k",
        with_video_configured: true,
        with_video_ratio: 0.2714285714285714,
        without_video_configured: true,
        without_video_ratio: 0.44285714285714284,
      },
    ],
  }),
}

const seedance26FlashRow = {
  ...seedance26Row,
  modelName: "doubao-seedance-2-6-flash-261215",
  modelRatio: 14,
  rawJson: JSON.stringify({
    doubao_video_output_pricing: [
      {
        resolution: "720p",
        with_video_configured: true,
        with_video_ratio: 0.6071428571428571,
        without_video_configured: true,
        without_video_ratio: 1,
      },
      {
        resolution: "1080p",
        with_video_configured: true,
        with_video_ratio: 0.5357142857142857,
        without_video_configured: true,
        without_video_ratio: 0.8928571428571429,
      },
    ],
  }),
}

describe("video token pricing", () => {
  it("解析 NewToken Seedance 2.6 的官方原价与 3.5 折", () => {
    const quote = pricingFromSource(seedance26Row)
    expect(quote.baseOfficialPrice).toBe(70)
    expect(quote.discountZhe).toBeCloseTo(3.5, 6)
    expect(quote.resolutions.map((row) => row.resolution)).toEqual(["720p", "1080p", "4k"])

    const p720 = quote.resolutions.find((row) => row.resolution === "720p")!
    expect(p720.officialWithoutVideo).toBeCloseTo(70, 6)
    expect(p720.officialWithVideo).toBeCloseTo(42, 6)
    expect(p720.hasWithVideo).toBe(true)

    const p1080 = quote.resolutions.find((row) => row.resolution === "1080p")!
    expect(p1080.officialWithoutVideo).toBeCloseTo(77, 6)
    expect(p1080.officialWithVideo).toBeCloseTo(46, 6)

    const p4k = quote.resolutions.find((row) => row.resolution === "4k")!
    expect(p4k.officialWithoutVideo).toBeCloseTo(31, 6)
    expect(p4k.officialWithVideo).toBeCloseTo(19, 6)
  })

  it("解析 Seedance 2.6 Flash 官方价且不会生成 4k", () => {
    const quote = pricingFromSource(seedance26FlashRow)
    expect(quote.baseOfficialPrice).toBe(28)
    expect(quote.discountZhe).toBeCloseTo(3.5, 6)
    expect(quote.resolutions.map((row) => row.resolution)).toEqual(["720p", "1080p"])
    expect(quote.resolutions[0].officialWithVideo).toBeCloseTo(17, 6)
    expect(quote.resolutions[1].officialWithoutVideo).toBeCloseTo(25, 6)
    expect(quote.resolutions[1].officialWithVideo).toBeCloseTo(15, 6)
  })

  it("按分组限制过滤 480p", () => {
    const quote = pricingFromSource({
      ...seedance26Row,
      groupName: "sd-官转3.5折无480p",
      rawJson: JSON.stringify({
        doubao_video_output_pricing: [
          { resolution: "480p", without_video_ratio: 1, with_video_ratio: 0.6 },
          { resolution: "720p", without_video_ratio: 1, with_video_ratio: 0.6 },
        ],
      }),
    })
    expect(quote.resolutions.map((row) => row.resolution)).toEqual(["720p"])
  })

  it("没有分档配置时回退到基础官方价", () => {
    const quote = pricingFromSource({
      modelName: "generic-video-token",
      modelRatio: 37.5,
      pricingJson: JSON.stringify({ group_ratio: 0.5 }),
      rawJson: "",
    })
    expect(quote.baseOfficialPrice).toBe(75)
    expect(quote.discountZhe).toBe(5)
    expect(quote.resolutions.map((row) => row.resolution)).toEqual(["720p", "1080p", "4k"])
    expect(quote.resolutions.every((row) => row.officialWithoutVideo === 75)).toBe(true)
    expect(quote.resolutions.every((row) => !row.hasWithVideo)).toBe(true)
  })

  it("720p 16:9 输出 5 秒：折合 0.5292 元/秒、每条 2.646 元", () => {
    const quote = quoteVideoTokenPrice({
      width: 1280,
      height: 720,
      fps: 24,
      outputSeconds: 5,
      inputSeconds: 0,
      officialUnitPrice: 70,
      discountZhe: 3.5,
    })!
    expect(quote.tokensPerSecond).toBe(21600)
    expect(quote.discountedUnitPrice).toBeCloseTo(24.5, 6)
    expect(quote.outputPerSecondPrice).toBeCloseTo(0.5292, 6)
    expect(quote.totalPrice).toBeCloseTo(2.646, 6)
    expect(quote.effectivePerOutputSecond).toBeCloseTo(0.5292, 6)
  })

  it("含 5 秒输入视频时按总 token 计费", () => {
    const quote = quoteVideoTokenPrice({
      width: 1280,
      height: 720,
      fps: 24,
      outputSeconds: 5,
      inputSeconds: 5,
      officialUnitPrice: 42,
      discountZhe: 3.5,
    })!
    expect(quote.discountedUnitPrice).toBeCloseTo(14.7, 6)
    expect(quote.outputPerSecondPrice).toBeCloseTo(0.31752, 6)
    expect(quote.totalTokens).toBeCloseTo(216000, 6)
    expect(quote.totalPrice).toBeCloseTo(3.1752, 6)
    expect(quote.effectivePerOutputSecond).toBeCloseTo(0.63504, 6)
  })

  it("分辨率和宽高比给出标准像素尺寸", () => {
    expect(dimensionsFor("720p", "16:9")).toEqual({ width: 1280, height: 720 })
    expect(dimensionsFor("720p", "9:16")).toEqual({ width: 720, height: 1280 })
    expect(dimensionsFor("480p", "16:9")).toEqual({ width: 864, height: 480 })
    const wide = dimensionsFor("1080p", "21:9")
    expect(wide.width % 2).toBe(0)
    expect(wide.height % 2).toBe(0)
    expect(wide.width / wide.height).toBeCloseTo(21 / 9, 1)
    expect(tokensPerSecondOf(1280, 720, 24)).toBe(21600)
  })

  it("官方预设可转换为报价数据", () => {
    const quote = presetToQuote(OFFICIAL_PRESETS[0])
    expect(quote.discountZhe).toBe(10)
    expect(quote.resolutions[0].officialWithoutVideo).toBe(70)
  })

  it("官方预设覆盖 Seedance 2.6 / 2.5 / 2.0 系列", () => {
    const ids = OFFICIAL_PRESETS.map((item) => item.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        "seedance-2.6",
        "seedance-2.6-flash",
        "seedance-2.5",
        "seedance-2.5-flash",
        "seedance-2.0",
        "seedance-2.0-fast",
        "seedance-2.0-mini",
      ]),
    )
    const p25 = OFFICIAL_PRESETS.find((item) => item.id === "seedance-2.5")!
    expect(p25.resolutions.map((row) => row.resolution)).toEqual([
      "480p",
      "720p",
      "1080p",
      "4k",
    ])
    expect(p25.resolutions.find((row) => row.resolution === "1080p")?.officialWithoutVideo).toBe(77)
    expect(p25.resolutions.find((row) => row.resolution === "1080p")?.officialWithVideo).toBe(46)
  })
})