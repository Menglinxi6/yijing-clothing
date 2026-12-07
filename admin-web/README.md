# 衣境管理后台（PC）

独立管理端项目，连接主项目同一套用户表与 `/api/admin/*` 接口。

## 打开方式

1. 先启动主项目后端（`server`，默认 3000 端口）
2. 浏览器访问：`http://localhost:3000/admin-web/`
3. 使用**有后台权限**的管理员手机号登录（`is_admin=1` 或已分配 `admin.*` 角色）

## 与前台区别

| | 前台 `/` | 管理端 `/admin-web/` |
|--|--|--|
| 形态 | 手机端登录页 | PC 侧栏控制台 |
| 登录接口 | `/api/auth/login` | `/api/auth/admin-login`（无权限直接拒绝） |
| 账号 | 手机号 | 手机号（同一 `users.account`） |

## 技术

HTML + CSS + 原生 JS，调用 Express + MySQL 已有 API，RBAC 权限与前台后台一致。
