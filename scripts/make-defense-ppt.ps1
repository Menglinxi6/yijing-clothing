# 衣境 · 答辩 PPT 生成脚本
$ErrorActionPreference = "Stop"
$outPath = "E:\毕业所用的项目\服装管理\衣境_答辩PPT.pptx"

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = [Microsoft.Office.Core.MsoTriState]::msoTrue
$pres = $ppt.Presentations.Add()

# 16:9
$pres.PageSetup.SlideWidth = 1219.2
$pres.PageSetup.SlideHeight = 685.8

function Add-BlankSlide($pres) {
  return $pres.Slides.Add($pres.Slides.Count + 1, 12) # ppLayoutBlank
}

function Add-TextBox($slide, $left, $top, $width, $height, $text, $size, $bold, $colorHex, $align) {
  $shape = $slide.Shapes.AddTextbox(1, $left, $top, $width, $height) # msoTextOrientationHorizontal
  $tf = $shape.TextFrame
  $tf.WordWrap = -1
  $tr = $tf.TextRange
  $tr.Text = $text
  $tr.Font.Name = "微软雅黑"
  $tr.Font.NameFarEast = "微软雅黑"
  $tr.Font.Size = $size
  $tr.Font.Bold = $(if ($bold) { -1 } else { 0 })
  # color RGB
  $r = [Convert]::ToInt32($colorHex.Substring(0,2), 16)
  $g = [Convert]::ToInt32($colorHex.Substring(2,4).Substring(0,2), 16)
  $b = [Convert]::ToInt32($colorHex.Substring(4,2), 16)
  $tr.Font.Color.RGB = $r + ($g * 256) + ($b * 65536)
  if ($align -eq "center") { $tr.ParagraphFormat.Alignment = 2 }
  elseif ($align -eq "right") { $tr.ParagraphFormat.Alignment = 3 }
  else { $tr.ParagraphFormat.Alignment = 1 }
  return $shape
}

function Set-SlideBg($slide, $r, $g, $b) {
  $slide.FollowMasterBackground = 0
  $fill = $slide.Background.Fill
  $fill.Solid()
  $fill.ForeColor.RGB = $r + ($g * 256) + ($b * 65536)
}

function Add-AccentBar($slide, $top) {
  $bar = $slide.Shapes.AddShape(1, 48, $top, 80, 6) # rectangle
  $bar.Fill.Solid()
  $bar.Fill.ForeColor.RGB = 0x2C + (0x5F * 256) + (0x4A * 65536) # #2C5F4A deep green
  $bar.Line.Visible = 0
}

# Colors: bg warm offwhite, accent forest, text dark
# ---------- Slide 1: 封面 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 220
Add-TextBox $s 48 240 1100 70 "衣 境" 54 $true "1A1A1A" "left" | Out-Null
Add-TextBox $s 48 320 1100 40 "把不会穿搭的人，和能提供服务的认证管家连起来" 18 $false "4A5560" "left" | Out-Null
Add-TextBox $s 48 420 1100 30 "毕业设计答辩 · 项目汇报" 14 $false "6B7280" "left" | Out-Null
Add-TextBox $s 48 600 1100 28 "线上演示：https://yijing.bond" 13 $false "2C5F4A" "left" | Out-Null

# ---------- Slide 2: 目录 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "汇报目录" 28 $true "1A1A1A" "left" | Out-Null
$toc = @"
01  项目名称与定位
02  项目背景：生活痛点与受众
03  核心模块与亮点
04  线上部署与亮点如何实现
05  做了哪些优化
"@
Add-TextBox $s 48 140 1000 400 $toc 20 $false "2D3748" "left" | Out-Null

# ---------- Slide 3: 项目名字 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "01  项目名称" 28 $true "1A1A1A" "left" | Out-Null
Add-TextBox $s 48 140 1100 50 "衣境" 40 $true "2C5F4A" "left" | Out-Null
$body1 = @"
定位：穿搭求助 × 认证管家 × 上门服务落地

• 用户侧：不会穿、需要妆造/整理时，有入口能找到人
• 管家侧：发布服务范围与能力，接附近订单
• 平台侧：连接供需；升级管家免费，每单固定抽取 5 元

技术栈：原生前端 + Node.js / Express + MySQL + 高德地图
"@
Add-TextBox $s 48 220 1100 380 $body1 16 $false "2D3748" "left" | Out-Null

# ---------- Slide 4: 背景 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "02  项目背景 · 生活里遇到什么问题" 26 $true "1A1A1A" "left" | Out-Null
$body2 = @"
日常痛点（男生女生都常见）
• 出门、通勤、面试、开会：今天穿什么、怎么打扮，临时不知道找谁问
• 怕不好看、不会搭配，缺少可信赖的本地服务渠道

从业者痛点
• 模特、主播、需要出镜的工作：频繁换造型、可能需上门妆造/整理
• 衣物多、家里易乱，有收纳与搭配记录需求

受众有多广？
• 不是少数人偶发困扰，而是「普通人日常决策 + 形象相关从业者」长期存在的需求
• 穿搭决策、本地生活服务、上门美业/整理类需求叠加，覆盖从学生到职场到内容从业者

衣境要做的事：不会穿 / 需要妆造整理的人  ↔  认证管家，求助有入口、服务能匹配、沟通预约能落地
"@
Add-TextBox $s 48 120 1120 520 $body2 15 $false "2D3748" "left" | Out-Null

# ---------- Slide 5: 核心模块 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "03  核心模块" 28 $true "1A1A1A" "left" | Out-Null
$body3 = @"
① 双身份：用户 / 管家（个人中心可升级管家，升级免费）
② 管家匹配：服务中心 + 半径 + 球面距离筛选（由近到远）
③ 多级定位：GPS（HTTPS）→ 城市中心 → IP 粗定位 → 手动选点
④ 分享社区：发穿搭/求助；管家可关注、私聊，再引导约上门
⑤ 衣橱管理：存单品，聊天时可从衣橱发给对方
⑥ 消息系统：互动通知 + 私聊（文字/图片/衣橱单品）
⑦ 订单变现：谈妥下单；每单平台固定抽取 5 元（金额/抽取/实收清晰）
⑧ 管理后台：RBAC 权限；用户/内容/订单/管家/位置配置
"@
Add-TextBox $s 48 120 1120 520 $body3 15 $false "2D3748" "left" | Out-Null

# ---------- Slide 6: 亮点 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "03  亮点（答辩重点）" 28 $true "1A1A1A" "left" | Out-Null
$body4 = @"
亮点 1｜真实距离匹配
管家设服务中心与半径 → 后端 Haversine 算距离 → 半径内才推送，按远近排序，业务能落地

亮点 2｜多级定位兜底
单一 GPS 太脆、单一 IP 太粗；HTTPS 精定位 + 城市/IP/手选点层层兜底，功能更稳

亮点 3｜连接闭环
分享求助 → 私聊（可发衣橱）→ 约上门/下单 → 每单抽 5 元，不是只做内容社区

亮点 4｜后台 RBAC + MassMarks
角色权限控制入口与接口；地图海量点用 MassMarks，对比普通 Marker 不卡顿

亮点 5｜可演示的线上环境
域名 + HTTPS + Nginx 反代；支持自动部署，答辩可直接打开线上站
"@
Add-TextBox $s 48 120 1120 520 $body4 15 $false "2D3748" "left" | Out-Null

# ---------- Slide 7: 部署与实现 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "04  线上部署与自动发布" 26 $true "1A1A1A" "left" | Out-Null
$body5 = @"
线上访问
• 域名：yijing.bond → 云服务器
• Nginx 反代到 Node :3000；证书做 HTTPS；安全组放行 80/443
• 精确定位依赖 HTTPS，这也是上线域名的原因之一

自动部署（CI/CD）
本机改代码 → git push → GitHub Actions / Gitee WebHook
→ SSH 进阿里云 → 执行 deploy-yijing.sh（拉代码、装依赖、重启）
→ 网站自动更新（不必每次手动登录服务器）

演示建议
打开 https://yijing.bond 走一遍：定位 → 管家匹配 → 分享/私聊 → 下单抽成 → 后台权限
"@
Add-TextBox $s 48 120 1120 520 $body5 15 $false "2D3748" "left" | Out-Null

# ---------- Slide 8: 亮点怎么实现 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "04  亮点怎么实现" 28 $true "1A1A1A" "left" | Out-Null
$body6 = @"
距离匹配：前端取经纬度；管家表存中心点+半径；后端球面距离，小于半径才返回并按距离排序

多级定位：优先浏览器 Geolocation（需 HTTPS）；失败用已选城市中心 / IP；仍失败则高德地图手动选点

消息：conversations + messages；POST 发信；约 3 秒轮询；is_read 进会话批量已读；图片 FormData → uploads

订单抽成：升级管家免费；成单写平台费 5 元；订单页展示订单金额 / 平台抽取 / 实收

RBAC：用户→角色→权限码；前端藏入口，后端接口 requirePerm；is_admin 视为超管

MassMarks：普通 Marker 两千点易卡；AMap.MassMarks 批量绘制，一万点拖动更顺（可对比演示）
"@
Add-TextBox $s 48 120 1120 520 $body6 14 $false "2D3748" "left" | Out-Null

# ---------- Slide 9: 优化了什么 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 48
Add-TextBox $s 48 64 1100 40 "05  优化了什么" 28 $true "1A1A1A" "left" | Out-Null
$body7 = @"
体验与业务
• 定位：从「只有 GPS」改为多级兜底，HTTP/无权限时仍可用
• 匹配：全国乱推 → 半径内真实距离，由近到远
• 变现：去掉「升级收费」干扰；改为成单固定抽 5 元，账单字段清晰
• 身份边界：管家发服务走管家页；分享页侧重用户求助/穿搭

工程与安全
• 上线 HTTPS + Nginx，满足定位与安全访问
• 自动部署：push 即更新，减少手工出错
• 后台：RBAC，普通用户无入口；接口二次鉴权
• 地图：MassMarks 解决海量点卡顿
• 消息/评论：未读已读、评论删除权限（楼主+本人）等规则补齐
"@
Add-TextBox $s 48 120 1120 520 $body7 14 $false "2D3748" "left" | Out-Null

# ---------- Slide 10: 收尾 ----------
$s = Add-BlankSlide $pres
Set-SlideBg $s 245 242 237
Add-AccentBar $s 220
Add-TextBox $s 48 240 1100 50 "谢谢老师、同学们" 36 $true "1A1A1A" "left" | Out-Null
Add-TextBox $s 48 310 1100 40 "欢迎提问与指导" 18 $false "4A5560" "left" | Out-Null
Add-TextBox $s 48 420 1100 80 "项目：衣境　｜　演示：yijing.bond`n技术：Express · MySQL · 高德 · RBAC · CI/CD" 14 $false "2C5F4A" "left" | Out-Null

# Save
if (Test-Path $outPath) { Remove-Item $outPath -Force }
$pres.SaveAs($outPath)
$pres.Close()
$ppt.Quit()

[System.Runtime.Interopservices.Marshal]::ReleaseComObject($pres) | Out-Null
[System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
[GC]::Collect()
[GC]::WaitForPendingFinalizers()

Write-Output "SAVED:$outPath"
