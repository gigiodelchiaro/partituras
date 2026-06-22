import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import YouTubeEmbed from "@/components/YouTubeEmbed.vue";

const ID = "dQw4w9WgXcQ";

describe("YouTubeEmbed", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube.com/watch?v=${ID}&list=abc`,
  ])("builds a privacy-friendly embed from %s", (url) => {
    const w = mount(YouTubeEmbed, { props: { url } });
    const iframe = w.find("iframe");
    expect(iframe.exists()).toBe(true);
    expect(iframe.attributes("src")).toBe(`https://www.youtube-nocookie.com/embed/${ID}`);
  });

  it("falls back to a link for an unrecognised URL", () => {
    const w = mount(YouTubeEmbed, { props: { url: "https://example.com/not-youtube" } });
    expect(w.find("iframe").exists()).toBe(false);
    expect(w.find("a").attributes("href")).toBe("https://example.com/not-youtube");
  });
});
