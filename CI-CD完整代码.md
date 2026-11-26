# 衣境 · CI/CD 自动部署完整代码（阿里云服务器）

> 远程服务器上实际使用的完整代码与命令。  
> Word 版：`E:\毕业笔记\cicd-完整代码.docx`  
> （原 `cicd.docx` 若正打开会被占用，故另存为完整代码版，可自行覆盖回去）

---

## 地址速查

| 用途 | 内容 |
|------|------|
| 公网网站 | http://39.97.241.239:3000 |
| Gitee | https://gitee.com/meng-linqian/yijing-clothing.git |
| Webhook | http://39.97.241.239:9000/deploy?token=menglinxi520 |
| 数据库 Host | bj-cdb-9uebya7c.sql.tencentcdb.com |
| 数据库端口 | 24044 |
| 库名 | yijing_clothing |

---

## 一、阿里云安全组

- TCP **3000**，来源 `0.0.0.0/0` → 跑网站  
- TCP **9000**，来源 `0.0.0.0/0` → 收 WebHook  

---

## 二、服务器一键安装三件套（完整命令）

在阿里云远程连接（root）整段执行：

```bash
cat > /root/yijing.env << 'EOF'
DB_HOST=bj-cdb-9uebya7c.sql.tencentcdb.com
DB_PORT=24044
DB_USER=root
DB_PASSWORD=menglinxi520
DB_NAME=yijing_clothing
DB_SSL=false
NODE_ENV=production
PORT=3000
EOF

cat > /root/deploy-yijing.sh << 'EOF'
#!/bin/bash
set -e
cd /root/yijing-clothing
git fetch origin main
git reset --hard origin/main
cd /root/yijing-clothing/server
npm install --omit=dev
set -a
source /root/yijing.env
set +a
pkill -f "node index.js" || true
sleep 1
node init-db.js || true
node migrate-all.js || true
nohup node index.js > /root/yijing.log 2>&1 &
echo "$(date) deploy ok" >> /root/yijing-deploy.log
EOF
chmod +x /root/deploy-yijing.sh

cat > /root/webhook-server.js << 'EOF'
const http = require("http");
const { spawn } = require("child_process");
const url = require("url");
const PORT = 9000;
http.createServer((req, res) => {
  const p = url.parse(req.url, true);
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (p.pathname !== "/deploy") {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    spawn("bash", ["/root/deploy-yijing.sh"], {
      detached: true,
      stdio: "ignore",
    }).unref();
    res.writeHead(200);
    res.end("ok");
  });
}).listen(PORT, "0.0.0.0", () => console.log("webhook :" + PORT));
EOF

pkill -f "webhook-server.js" || true
nohup node /root/webhook-server.js > /root/webhook.log 2>&1 &
echo "webhook started"
ss -lntp | grep 9000
curl -s "http://127.0.0.1:9000/deploy"; echo
```

---

## 三、三个文件完整内容（讲解/论文可直接贴）

### 1. `/root/yijing.env`（数据库配置）

```env
DB_HOST=bj-cdb-9uebya7c.sql.tencentcdb.com
DB_PORT=24044
DB_USER=root
DB_PASSWORD=menglinxi520
DB_NAME=yijing_clothing
DB_SSL=false
NODE_ENV=production
PORT=3000
```

### 2. `/root/deploy-yijing.sh`（拉代码、重启）

```bash
#!/bin/bash
set -e
cd /root/yijing-clothing
git fetch origin main
git reset --hard origin/main
cd /root/yijing-clothing/server
npm install --omit=dev
set -a
source /root/yijing.env
set +a
pkill -f "node index.js" || true
sleep 1
node init-db.js || true
node migrate-all.js || true
nohup node index.js > /root/yijing.log 2>&1 &
echo "$(date) deploy ok" >> /root/yijing-deploy.log
```

### 3. `/root/webhook-server.js`（9000 听通知）

```javascript
const http = require("http");
const { spawn } = require("child_process");
const url = require("url");
const PORT = 9000;
http.createServer((req, res) => {
  const p = url.parse(req.url, true);
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (p.pathname !== "/deploy") {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    spawn("bash", ["/root/deploy-yijing.sh"], {
      detached: true,
      stdio: "ignore",
    }).unref();
    res.writeHead(200);
    res.end("ok");
  });
}).listen(PORT, "0.0.0.0", () => console.log("webhook :" + PORT));
```

---

## 四、演示时展示命令

```bash
cat /root/yijing.env
cat /root/deploy-yijing.sh
cat /root/webhook-server.js
ss -lntp | grep 9000
```

---

## 五、Gitee WebHook

- URL：`http://39.97.241.239:9000/deploy?token=menglinxi520`
- 密码：**留空**
- 事件：Push
- 测试：ok

---

## 六、本机日常推送

```powershell
cd "E:\毕业所用的项目\服装管理"
git add .
git commit -m "更新说明"
git push origin main
```

---

## 七、链路小结

```
push → Gitee WebHook → 阿里云:9000 → webhook-server.js
 → deploy-yijing.sh → 读 yijing.env → 网站:3000 更新
```

腾讯云 MySQL 只存数据；自动部署主要更新网站代码。
