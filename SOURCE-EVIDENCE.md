# 8419 源码恢复记录（2026-12-16）

**结论：隔离重建的可执行文件和 8419 在运行的进程文件逐字节相同。** 宿主机 8419 映射至容器 8418/tcp；两次只读检查的 PID 与 SHA-256 一致。本次未部署，不代表重新构建了完整镜像或执行了业务测试。

## 来源与边界

只读核对生产 8419 端口、Docker 容器和宿主机 `/proc/2415705/exe`。未启动或重启服务，未导出环境变量或数据库。源码取自 `/var/backups/ops8419-20261215-FPFlRrKw/src` 的工作树，不是单独检出 HEAD。

- 容器 `ohlao-canvas`，启动时间 `2026-12-15T08:12:33.720985278Z`，可执行文件 `/usr/local/bin/upstream-ops`。
- 镜像 `ohlao-ops:plaza-history-20261215-eebd5f5f`，ID `sha256:56c9e50bd521237c365920933890f7a14cc8525376fcbe065a5533ce4e7c7f57`，与备份目录 `build.log` 最后写出的 ID 一致。
- 运行文件 SHA-256 `c22c77b16e721d77655aa64b70bb2702c3dc3a9317d79c85b713e04b3cffec3e`，远端进程文件与本地解压样本一致，26,947,768 字节。
- Git 基线 `6f8503f01c769547758196bce8833542085bdf95`。`delta.tar.gz` SHA-256 `eebd5f5f93ab45381442aac4bb0cfda143f9c9bb037b8732edc03ad474ec10e2`，前八位对应镜像标签。补丁包清单与工作树以下 11 项相符，`tar -d` 未输出差异。

```text
M  backend/api/ohlao_upstream_models.go
M  backend/connector/newapi/model_plaza.go
M  backend/connector/sub2api/model_plaza.go
M  backend/connector/weixiang/model_plaza.go
M  backend/storage/storage.go
M  backend/storage/upstream_model.go
M  frontend/app/model-plaza-page.tsx
?? backend/storage/plaza_diff.go
?? backend/storage/plaza_history.go
?? frontend/app/model-plaza-changes.tsx
?? frontend/app/model-plaza-diff.ts
```

## 交付清单校验

排除 `.git` 和本记录后，远端及本地各 511 个文件。按相对路径排序的 SHA-256 清单总哈希均为 `6102f710e24270d3d2f5541684556b9e0bc1a01db81c777ce965327e58b99355`。校验覆盖路径和文件内容，不含时间戳与权限。Windows 解包后按原名恢复了 `docs/UI-UX优化方案-2026-12-09.md`。请在干净副本根目录、构建前用 GNU 工具复核，注意保持原始换行：

```sh
find . -path ./.git -prune -o -type f ! -path ./SOURCE-EVIDENCE.md -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum
```

`D:\ohlao-8419-p0` 仅用于交叉核对：同路径 476 项 SHA-256 全部一致。备份独有 35 项，包括 Dockerfile、Compose、示例配置、部署脚本、文档与 CI。未混入 P0 独有的 5 个测试文件、OPS-P0-API.md、基线压缩包、日志和临时目录。

保留前端锁文件、`frontend/vendor` 下 5 个 `file:` 依赖包、`web/dist/.gitkeep` 占位和配置模板。未纳入生产实际配置、Git 元数据、数据库、进程样本、构建日志、node_modules 或构建输出。对示例配置和常见密钥模式做了静态检查。

## 隔离重建

本地 Docker 引擎不可用，按 Dockerfile 的构建步骤在独立副本重建 Linux 可执行文件，不重建镜像。前端使用 Windows Node 23.4.0、pnpm 10.4.0（生产构建日志为 Node 22 Alpine），在 `frontend` 下执行 `pnpm install --frozen-lockfile --ignore-scripts` 和 `pnpm build`。生成 80 个文件，逐文件检索，80 份内容均能在运行文件中找到完整字节。仅在构建副本中将 `web/dist` 整目录替换为 `frontend/dist`，不保留占位文件。

`go version -m` 读取运行文件：Go 1.24.13、linux/amd64、GOAMD64=v1、CGO_ENABLED=0、trimpath。按备份构建日志执行：

```sh
GOTOOLCHAIN=go1.24.13 GOWORK=off GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -buildvcs=false -trimpath -ldflags='-s -w' -o ../clean ./cmd/server
sha256sum ../clean
```

首次在外层 Git 工作区下编译未指定 `-buildvcs=false`，得到 `f94de6368a754c8fb36393fbe0c5acd9bb01ad0432370a9b8981038c6a692d3d`。`go version -m` 显示该文件多了外层仓库的版本、提交与脏状态。Dockerfile 的 Go 阶段不复制 `.git`。在相同构建副本上仅加 `-buildvcs=false` 排除外层版本信息后，Windows 交叉编译退出码为 0，得到 `c22c77b16e721d77655aa64b70bb2702c3dc3a9317d79c85b713e04b3cffec3e`，全文件 `Buffer.equals` 返回 `true`。
