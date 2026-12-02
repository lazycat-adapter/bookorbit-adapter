# BookOrbit 懒猫微服适配器

在懒猫微服中搭建个人数字书库，集中导入、整理、阅读和管理电子书、PDF、有声书与漫画。

本仓库将 BookOrbit 的官方 Linux amd64 镜像与 PostgreSQL 18（pgvector）打包为 `cloud.lazycat.app.bookorbit`。原应用 `cloud.lazycat.app.bookorbit1` 拥有独立的入口、账号和数据。新应用使用子域名 `bookorbit2`。[BookOrbit 上游项目](https://github.com/bookorbit/bookorbit)

## 首次使用

1. 微服管理员在容器管理中打开本应用的 `bookorbit` 服务终端，以 root 身份执行 `cat /run/bookorbit-secrets/SETUP_BOOTSTRAP_TOKEN`。在 BookOrbit 初始化页面填入令牌、用户名、姓名、邮箱和密码。网关只允许已登录的微服管理员从当前应用页面提交首次设置。
2. 新建书库时选择 `/books`。导入电子书时可以从本机或懒猫网盘选择文件。网盘文件选择器使用当前微服用户的权限。
3. 团队成员使用各自的 BookOrbit 账号。微服按用户保存注册、初始化或登录成功后的凭据。再次打开登录页时可自动登录。
4. 使用支持 OPDS 的阅读器时，先在 BookOrbit 设置中启用 OPDS 并创建 OPDS 专用账号。通过微服网络连接设置页面给出的 `https://<应用域名>/api/v1/opds`，在阅读器中输入专用账号及密码。关闭 OPDS 后，阅读器将无法再访问书库。

BookOrbit 网页、普通 API、OPDS 账号管理和网盘文件桥均使用微服登录。OPDS 目录及书籍传输使用上游的 OPDS 鉴权，封面也可使用上游签发的签名链接。外部元数据等联网功能可在微服中授予互联网权限后使用。

## 数据

| 微服应用目录 | 容器目录 | 内容 |
| --- | --- | --- |
| `/lzcapp/var/books` | `/books` | 书库原文件 |
| `/lzcapp/var/app-data` | `/data` | 封面、书籍缓存及其他应用文件 |
| `/lzcapp/var/book-dock` | `/data/book-dock` | 待导入的 Book Dock 文件 |
| `/lzcapp/var/postgres` | `/var/lib/postgresql` | PostgreSQL 18 数据库，包括账号、书目、阅读进度 |
| `/lzcapp/var/secrets` | `/run/bookorbit-secrets` | 首次初始化令牌、登录签名和凭据加密密钥，仅容器 root 可读 |

备份文件级数据时先停止应用并保留上表中的五个目录。数据库口令由微服为此应用生成，同一设备上重启或升级后复用。跨设备恢复数据库须另外处理数据库角色口令。

## 上游与许可

BookOrbit 的软件和界面由 [BookOrbit](https://github.com/bookorbit/bookorbit) 提供。官方镜像内的 About / Legal Notices 页面、许可证、NOTICE 和附加条款随原始镜像分发。版权归 neon (2025–2026) 和各位贡献者所有。[GNU AGPLv3](https://github.com/bookorbit/bookorbit/blob/v3.11.0/LICENSE) · [附加条款](https://github.com/bookorbit/bookorbit/blob/v3.11.0/ADDITIONAL_TERMS.md)

## 更新与构建

GitHub Actions 每天北京时间 12:47 检查 BookOrbit 的稳定标签 `vX.Y.Z`。两个服务都先解析 Linux amd64 摘要并转存到懒猫镜像仓库，打包只接受转存完成的镜像。数据库保持 PostgreSQL 18 系列。变更数据库主版本前需要单独安排数据升级。

推送触发测试和更新预览。手动运行 **Update BookOrbit for LazyCat** 时，默认勾选的 `dry-run` 仅检查版本；取消勾选后可构建并送审。修复被拒审版本后可同时开启 `retry-rejected`。定时任务和手动送审使用组织 Secret `LZC_API_TOKEN`，对应开发者需拥有此应用权限。应用商店审核状态由通用工作流记录在 `.lazycat-action.lock.yml`。

本地验证需安装 Node.js、Python 3、PyYAML 和 lzc-cli。

```bash
/usr/bin/python3 -B -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.*
lzc-cli project build
```
