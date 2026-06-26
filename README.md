# HapFlow 论文复现实验代码

本项目是对 HapFlow 论文进行复现的实验代码仓库，主要用于整理和运行论文中的相关实验，并保存实验过程中的输出结果。

## 项目结构

- `hapflow/`：HapFlow 的核心实现与实验脚本。
- `hapflow/tests/`：本项目主要的实验代码路径，包含论文复现实验的入口脚本与批量测试脚本。
- `hapflow/out/`：实验输出目录，用于保存实验运行结果和中间输出文件。
- `arkanalyzer/`：HapFlow 依赖的静态分析框架。
- `HapBench/`：用于实验评估的基准测试用例集合，未随本仓库提交。
- `datasets/`：实验中使用的应用样本与辅助数据，未随本仓库提交。

本地的 `sdk/`、`doc/`、`HapBench/` 和 `datasets/` 目录已加入 Git 忽略规则，不会作为远程仓库内容提交。若复现实验时缺少这些目录或相关文件，请到 HapFlow 论文的官方代码仓库或官方复现实验资源中查找并按本地环境补齐。

## 环境准备

运行实验前，请确保本机已安装以下环境：

- Node.js 16 或更高版本
- npm
- TypeScript

安装依赖：

```bash
cd arkanalyzer
npm install

cd ../hapflow
npm install
```

## 实验复现

论文复现实验的主要代码位于 `hapflow/tests`。常用实验脚本包括：

- `hapflow/tests/RealAppTest.ts`
- `hapflow/tests/SmallRealAppBatchTest.ts`
- `hapflow/tests/PerformanceBatchTest.ts`
- `hapflow/tests/AblationBenchTest.ts`

实验运行后的结果主要输出到 `hapflow/out`。该目录中的输出文件可作为查看实验结果格式和复现实验结果的参考。

## 配置说明

实验相关配置文件主要位于 `hapflow/tests/resources`：

- `sources.json`：Source API 配置。
- `sinks.json`：Sink API 配置。
- `ifdsTestConfig.json`：实验运行配置，包括目标应用路径和 SDK 路径等。

在本地复现实验时，请根据本机环境确认配置文件中的 SDK 路径指向有效的本地 SDK 目录。
如果本仓库中缺少基准测试、数据集、SDK 或实验说明文档等辅助文件，请参考 HapFlow 论文官方代码中的对应目录结构进行补充。
pflow/tests/BenchTest.ts`.