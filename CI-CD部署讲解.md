# 衣境 · CI/CD 自动部署讲解稿

> 项目：衣境服装管理  
> 仓库：https://github.com/Menglinxi6/yijing-clothing  
> 线上：http://39.97.241.239:3000  
> 用途：答辩 / 课堂讲解（讲清流程即可）

---

## 一、一句话说明什么是自动部署

**自动部署**不是「电脑一改代码，网站马上变」，而是：

> 开发者把代码推到 Git 仓库后，云端自动登录服务器、拉最新代码、重启服务，网站随之更新。

本机负责改代码；GitHub / Gitee 负责存代码并触发；阿里云负责真正跑网站。

---

## 二、整体架构（画图可照抄）

```
┌─────────────┐     git push      ┌──────────────────┐
│  本机开发    │ ───────────────► │ GitHub / Gitee   │
│ 改前端/后端  │                  │   代码仓库        │
└─────────────┘                  └────────┬─────────┘
                                          │
                    触发（Actions 或 WebHook）
                                          │
                                          ▼
                                 ┌─────────────────┐
                                 │  阿里云 ECS      │
                                 │ 39.97.241.239   │
                                 │ deploy-yijing.sh│
                                 │ 拉代码 → 重启    │
                                 └────────┬────────┘
                                          │
                                          ▼
                                 网站 :3000 更新
```

### 两条链路（可同时存在）

| 链路 | 触发方式 | 常用场景 |
|------|----------|----------|
| **GitHub Actions** | push 到 `main` 后，Actions SSH 进服务器执行脚本 | 国外仓库、答辩演示「国外版 CI/CD」 |
| **Gitee WebHook** | push 后 WebHook 打服务器 9000 端口 | 国内网络更稳，日常更新 |

两条最终都执行**同一个**服务器脚本：`/root/deploy-yijing.sh`。

---

## 三、端口分别干什么（容易讲错，重点记）

| 端口 | 作用 |
|------|------|
| **3000** | 用户浏览器访问网站（前后端同服务） |
| **22** | GitHub Actions 用 SSH 登录服务器做部署 |
| **9000** | （可选）Gitee WebHook 接收推送通知 |

Secrets 里的 `SERVER_HOST` **只填公网 IP**，例如 `39.97.241.239`，**不要写成** `39.97.241.239:3000`。

- 打开网页 → 用 **3000**  
- 自动登录服务器部署 → 用 **22**

---

## 四、第一次怎么配（一次性，配完不用反复做）

### 步骤 1：把代码上传到 GitHub

1. GitHub 新建空仓库（不要勾选 README）  
2. 本机项目目录执行：

```powershell
git remote add github https://github.com/你的用户名/仓库名.git
git add .
git commit -m "第一次上传"
git push -u github main
```

（国内网络不稳时可开 VPN。）

### 步骤 2：阿里云安全组

ECS → 安全组 → 入方向放行：

- TCP **22**（SSH / Actions 部署）  
- TCP **3000**（网站访问）  

### 步骤 3：服务器准备「三件套」

| 文件 | 作用 |
|------|------|
| `/root/yijing-clothing` | 项目代码目录 |
| `/root/yijing.env` | 数据库等环境变量 |
| `/root/deploy-yijing.sh` | 拉代码、装依赖、重启 Node |

脚本核心逻辑：

```bash
cd /root/yijing-clothing
git fetch origin main
git reset --hard origin/main
cd server
npm install --omit=dev
# 读环境变量 → 杀旧进程 → 迁移 → 启动 node
```

### 步骤 4：GitHub 配置 Secrets（密码保险箱）

仓库 → **Settings → Secrets and variables → Actions**，新建：

| Name | 填什么 |
|------|--------|
| `SERVER_HOST` | 阿里云 ECS 公网 IP（如 `39.97.241.239`） |
| `SERVER_USER` | 一般是 `root` |
| `SERVER_PASSWORD` | **云服务器登录密码**（不是数据库密码） |

可选：`SERVER_PORT` = `22`

### 步骤 5：确认 Actions 工作流

仓库内已有：`.github/workflows/deploy.yml`

作用：push 到 `main`（或网页上点 Run workflow）时，用上面 Secrets SSH 到服务器，执行 `deploy-yijing.sh`。

### 步骤 6：验证是否成功

1. 打开 Actions 页，看运行结果：  
   - **绿色** = 部署成功  
   - **红色** = Secrets / 安全组 / 脚本有问题  
2. 浏览器打开：http://39.97.241.239:3000  
3. 确认页面已是最新内容  

---

## 五、配好之后日常怎么用（答辩必问）

### 推荐日常（国内更稳）

```powershell
# 本机
git add .
git commit -m "更新说明"
git push origin main          # origin = Gitee
```

然后阿里云远程执行一句：

```bash
bash /root/deploy-yijing.sh
```

### GitHub 能打开、VPN 通时

```powershell
git push github main
```

推上去后 Actions **自动跑**，一般不用每次再点 Run workflow。  
Run workflow 只是**手动再部署一次**（测试用）。

### 记一句

| 动作 | 结果 |
|------|------|
| 只改本机、不 push | 线上不变 |
| push 到仓库 + 部署脚本跑通 | 线上更新 |
| 看 Actions 绿勾 | 证明 CI/CD 链路通了 |

---

## 六、换一个新项目呢？

| 事项 | 是否一样 |
|------|----------|
| 上传 GitHub 的步骤 | **一样**（新建仓库 → add/commit/push） |
| 自动部署配置 | **每个项目单独配**（新仓库、新目录、新脚本或改路径、新 Actions） |
| Secrets 里的 IP/账号 | 若还是同一台阿里云，可以相同 |

不能把「衣境」这一套文件直接当成所有项目的自动部署，但**方法和流程是通用的**。

---

## 七、老师面前可以怎么讲（30 秒版）

1. 「代码托管在 GitHub（国外）和 Gitee（国内）。」  
2. 「我配置了 GitHub Actions：push 到 main 后，云端用 SSH 登录阿里云。」  
3. 「服务器执行统一脚本：拉最新代码、安装依赖、重启 Node 服务。」  
4. 「网站跑在 3000 端口；部署走 22 端口，HOST 只填公网 IP。」  
5. 「Actions 绿色表示部署成功，刷新公网页面即可验证。」  

---

## 八、常见问题速查

| 问题 | 原因 / 处理 |
|------|-------------|
| GitHub / Actions 打不开 | 国内网络限制，开 VPN 或换热点 |
| Actions 绿了网站还是旧的 | 服务器 `origin` 拉的是 Gitee，要保证 Gitee 也有最新代码；或手动跑 `deploy-yijing.sh` |
| Actions 红色 Permission denied | Secrets 密码错，或安全组没放行 22 |
| HOST 要不要写 :3000 | **不要**；HOST 是 SSH 连服务器的 IP |
| 本机改了线上没变 | 还没 push，或部署脚本没执行成功 |

---

## 九、检查清单（演示前过一遍）

- [ ] GitHub 仓库能打开，有 `.github/workflows/deploy.yml`  
- [ ] Secrets：HOST / USER / PASSWORD 已填  
- [ ] 安全组：22、3000 已放行  
- [ ] 服务器存在 `deploy-yijing.sh` 且能手动跑通  
- [ ] Actions 至少有一次绿色成功记录  
- [ ] 公网 http://39.97.241.239:3000 能打开且为最新版  

---

*文档对应项目：衣境 · 服装管理；与 `GitHub自动部署说明.md`、`CI-CD完整代码.md` 配套使用。*
