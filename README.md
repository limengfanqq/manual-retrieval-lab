# 售后手册检索对照实验

[试问与复核](https://limengfanqq.github.io/manual-retrieval-lab/)  ·  [检查旧版误引](https://limengfanqq.github.io/manual-retrieval-lab/#H06)  ·  [查看无依据召回](https://limengfanqq.github.io/manual-retrieval-lab/#H14)

用户说「HL-60 少收到一个收纳袋，登记漏发要留哪些凭证？」旧手册要求拍开箱全景，现行手册要求拍两张照片。用哪个版本，会直接改变客户需要补交的材料。

这里有 24 条虚构手册、12 道开发题和 16 道留出题。先在开发题中分别选好两种检索方法的阈值，再逐题对照。页面还可以比较相同阈值，输入临时问题或下载 JSON 明细。自拟问题在浏览器内计算，不写入导出文件。

## 观察到的取舍

| 留出集 | 首条命中 ↑ | 前三命中 ↑ | 无答案误召回 ↓ | 总体判对 ↑ |
| --- | ---: | ---: | ---: | ---: |
| 字符检索，阈值 0.40 | 6/11 | 6/11 | 1/5 | 10/16 |
| 先筛型号与版本，阈值 0.15 | 10/11 | 10/11 | 2/5 | 13/16 |
| 先筛型号与版本，阈值 0.40 | 6/11 | 6/11 | 0/5 | 11/16 |

三行只在这份模拟题库上有效。第三行是同阈值诊断。H14 问的是含运费的价格，找到了正确型号的料号仍然答不了这道题。H16 的发货时效也缺依据。这种情况下应继续核对数据来源。

## 本地复算

Node.js 24 已验证，无需安装依赖，也可以下载[独立测试包](./docs/source.zip)解压。进入含有 engine 文件夹的目录，执行以下命令。

```sh
node --test engine/engine.test.mjs
node engine/run.mjs
node engine/audit.mjs H06
node engine/audit.mjs H14
```

[方法与样本限制](./engine/README.md) · [字符评分与筛选规则](./engine/retrieval.mjs) · [指标与阈值选择](./engine/evaluate.mjs) · [逐题结果](./engine/report.json)

网页在 docs 目录，直接打开 index.html 即可使用。若要重建页面，在 macOS 或 Linux 安装 Node.js、zip 和项目的开发依赖后执行 `npm run build`。重建前请保留自己的修改。

案例、程序、数据和页面由账号持有人授权 OpenAI Codex 辅助制作。没有使用客户数据，未评估生成模型的回答质量。欢迎在 [Issues](https://github.com/limengfanqq/manual-retrieval-lab/issues) 用虚构示例讨论评测需求，请勿公开内部资料、密钥或私人联系方式。
