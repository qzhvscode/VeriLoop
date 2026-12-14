# 第三方组件许可

本目录引用了以下开源组件的源码。按许可要求保留原始版权声明。

## React Bits

- 来源：https://github.com/DavidHDev/react-bits（TS + Tailwind 版本）
- 使用的组件：CountUp、BlurText、ShinyText、SpotlightCard、Aurora、AnimatedContent（v0.1）；LiquidEther、DecryptedText、TextType、Counter、ScrollStack、GradientText、GooeyNav、ClickSpark、GridScan、ElectricBorder（v0.2），位于 `src/components/reactbits/`，除文件头注释外未修改
- 许可：MIT + Commons Clause。允许作为应用的一部分使用；不得单独出售、再许可或再分发这些组件本身

```text
MIT + Commons Clause License Condition v1.0

Copyright (c) 2026 David Haz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, and distribute the Software **as part of an application, website, or product**, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

## Commons Clause Restriction

You may use this Software, including for any commercial purpose, **so long as you do not sell, sublicense, or redistribute the components themselves-whether alone, in a bundle, or as a ported version.**

The same restriction covers the React Bits tools (Background Studio, Texture Lab, Shape Magic, Center Stage, Sound Lab and any tools added later) and the sounds in the sound library. **You may not sell, sublicense, or redistribute the tools or the sounds themselves, or offer the tools or a substantially similar copy of them as a hosted service-whether alone, in a bundle, or as a ported version.**

What you make with the tools is yours to use. You can use exported code, images, videos, and audio files in any personal or commercial application, website, or product, including paid ones. **You may not sell or redistribute the exports on their own, either individually or as the product itself, such as a sound, texture, background, or template pack.**

## No Warranty

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Uiverse.io（galaxy）

- 来源：https://github.com/uiverse-io/galaxy
- 使用的元素：loaders/Bodyhc_witty-robin-88（斜纹进度条，见 `src/index.css` 的 `.lab-loader`）；Toggle-switches/alexruix_unlucky-pug-99（主题开关，见 `src/components/uiverse/ThemeSwitch.tsx`）。颜色改为主题变量，开关补了文字标签和焦点样式
- 许可：MIT

```text
MIT License

Copyright (c) 2023 Uiverse.io

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## GSAP

- AnimatedContent 依赖的动画库，npm 包 `gsap`，按其官方 Standard License 免费使用，许可见 https://gsap.com/standard-license

## 其他开源依赖（v0.2）

- three.js（MIT）、@react-three/fiber / drei / postprocessing（MIT）、react-force-graph-2d（MIT）

## v0.3 新增

- React Bits：DotGrid、SplitText（依赖 gsap 及其 SplitText 插件、@gsap/react）
- d3-sankey（ISC）
- 字体（SIL Open Font License 1.1）：Fraunces、Outfit、JetBrains Mono、Instrument Serif、Noto Sans SC、Noto Serif SC、霞鹜文楷屏幕阅读版，经 @fontsource 与 lxgw-wenkai-screen-webfont 包引入
