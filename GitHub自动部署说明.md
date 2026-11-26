# 衣境 · GitHub 自动部署到阿里云（国外版）

国内继续用 **Gitee + WebHook**；  
国外再用 **GitHub + Actions**：push 后由 GitHub 远程 SSH 到同一台阿里云，执行已有的 `deploy-yijing.sh`。

两边可以同时存在，互不影响。

---

## 整体流程

```
本机改代码
   │ git push
   ▼
GitHub（国外代码仓库）
   │ GitHub Actions 自动跑
   ▼
SSH 登录阿里云
   │
   ▼
执行 /root/deploy-yijing.sh
   │
   ▼
网站 http://39.97.241.239:3000 更新
```

和 Gitee 的差别：

| | 国内 Gitee | 国外 GitHub |
|--|------------|-------------|
| 触发方式 | WebHook 打到服务器 9000 | Actions 主动 SSH 进服务器 |
| 要不要开 9000 | 要 | 不必须（用 22 端口 SSH） |
| 部署脚本 | 同一个 `deploy-yijing.sh` | 同一个 |

---

## 第 1 步：GitHub 新建空仓库

1. 打开 https://github.com/new（国内打不开就开 VPN）  
2. Repository name：`yijing-clothing`  
3. 选 Public 或 Private 均可  
4. **不要**勾选 Add README  
5. Create repository  
6. 复制仓库地址，例如：  
   `https://github.com/你的用户名/yijing-clothing.git`

---

## 第 2 步：本机把代码推到 GitHub

在项目目录 PowerShell：

```powershell
cd "E:\毕业所用的项目\服装管理"

# 保留 Gitee，再加一个叫 github 的远程
git remote remove github 2>$null
git remote add github https://github.com/你的用户名/yijing-clothing.git

git add .
git add .github/workflows/deploy.yml
git commit -m "ci: add GitHub Actions deploy" 
# 若提示 nothing to commit 可跳过 commit

git push -u github main
```

说明：

- `origin` 可以继续指 Gitee  
- `github` 专门推国外  
- 若 `git push github` 超时，需要 VPN 或换网络  

也可双击旧的 `推送到GitHub.bat`（会改 origin，用之前先确认）。

---

## 第 3 步：阿里云放行 SSH（22）

阿里云 ECS → 安全组 → 入方向：

- 协议：TCP  
- 端口：`22`  
- 来源：`0.0.0.0/0`（或仅用于演示）  

确保服务器上已有：

- `/root/deploy-yijing.sh`  
- `/root/yijing.env`  
- 项目目录 `/root/yijing-clothing`  

（国内那套三件套已经有的话不用重装。）

---

## 第 4 步：GitHub 配置 Secrets（密码保险箱）

打开你的 GitHub 仓库：

**Settings → Secrets and variables → Actions → New repository secret**

添加这 3 个：

| Name | Value（示例） |
|------|----------------|
| `SERVER_HOST` | `39.97.241.239` |
| `SERVER_USER` | `root` |
| `SERVER_PASSWORD` | 你的阿里云服务器登录密码 |

可选：

| Name | Value |
|------|--------|
| `SERVER_PORT` | `22` |

---

## 第 5 步：确认 Actions 工作流文件已在仓库里

本仓库已包含：

`.github/workflows/deploy.yml`

推到 GitHub 后，打开仓库 **Actions** 页，应能看到 **Deploy to Aliyun**。

---

## 第 6 步：测试自动部署

1. 随便改一个字（如 `index.html` 标题）  
2. 推到 GitHub：

```powershell
git add .
git commit -m "test: github auto deploy"
git push github main
```

3. 打开 GitHub → **Actions** → 点最新一次运行  
4. 变绿 = 成功  
5. 刷新 http://39.97.241.239:3000 看是否更新  

也可在 Actions 页点 **Run workflow** 手动跑一次。

---

## 以后日常怎么用

```powershell
# 国内 + 国外都更新（推荐）
git add .
git commit -m "更新说明"
git push origin main
git push github main
```

- `origin` = Gitee（国内 WebHook 自动部署）  
- `github` = GitHub（Actions 自动部署）  

两次都会打到同一台阿里云，脚本一样，后执行的那次为准。

---

## 老师面前怎么讲（国外版）

1. 「国内用 Gitee WebHook；国外用 GitHub Actions。」  
2. 「代码 push 到 GitHub 后，Actions 在云端跑，通过 SSH 登录我的阿里云。」  
3. 「执行同一个 `deploy-yijing.sh`：拉代码、装依赖、重启。」  
4. 「打开 Actions 绿色勾 + 刷新公网页面，证明国外链路也通了。」

---

## 常见问题

| 问题 | 处理 |
|------|------|
| push GitHub 超时 | 开 VPN，或用手机热点再试 |
| Actions 红了，Permission denied | Secrets 里密码是否正确；安全组是否放行 22 |
| Actions 绿了网站没变 | 服务器上 `cat /root/yijing-deploy.log`；是否指错目录 |
| 和 Gitee 冲突吗 | 不冲突，两套触发器，同一部署脚本 |

---

## 检查清单

- [ ] GitHub 空仓库已创建  
- [ ] `git push github main` 成功  
- [ ] Secrets：HOST / USER / PASSWORD 已填  
- [ ] 安全组 22 已放行  
- [ ] Actions 跑通变绿  
- [ ] 公网页面能看到更新  
