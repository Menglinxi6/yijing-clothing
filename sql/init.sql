-- 衣境 · 服装管理系统数据库
-- 字符集：utf8mb4（支持中文与表情）

CREATE DATABASE IF NOT EXISTS `yijing_clothing`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_general_ci;

USE `yijing_clothing`;

-- 用户表（登录 / 注册）
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `nickname` VARCHAR(50) NOT NULL DEFAULT '' COMMENT '昵称',
  `account` VARCHAR(100) NOT NULL COMMENT '账号：手机号或邮箱',
  `password` VARCHAR(255) NOT NULL COMMENT '密码（建议存哈希）',
  `avatar` VARCHAR(255) DEFAULT NULL COMMENT '头像地址',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '状态：1正常 0禁用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_account` (`account`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

-- 服饰分类
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '分类ID',
  `name` VARCHAR(50) NOT NULL COMMENT '分类名称',
  `sort` INT NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='服饰分类';

-- 衣物表
CREATE TABLE IF NOT EXISTS `clothes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '衣物ID',
  `user_id` INT UNSIGNED NOT NULL COMMENT '所属用户',
  `category_id` INT UNSIGNED DEFAULT NULL COMMENT '分类',
  `name` VARCHAR(100) NOT NULL COMMENT '名称',
  `brand` VARCHAR(80) DEFAULT NULL COMMENT '品牌',
  `color` VARCHAR(40) DEFAULT NULL COMMENT '颜色',
  `size` VARCHAR(20) DEFAULT NULL COMMENT '尺码',
  `season` VARCHAR(20) DEFAULT NULL COMMENT '季节',
  `image` VARCHAR(255) DEFAULT NULL COMMENT '图片',
  `price` DECIMAL(10,2) DEFAULT NULL COMMENT '价格',
  `remark` VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_category_id` (`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='衣物表';

-- 初始分类
INSERT INTO `categories` (`name`, `sort`) VALUES
('上衣', 1),
('裤子', 2),
('裙子', 3),
('外套', 4),
('鞋子', 5),
('配饰', 6)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 演示账号（明文仅便于联调，正式环境请改哈希）
INSERT INTO `users` (`nickname`, `account`, `password`)
VALUES ('演示用户', 'demo@yijing.com', '123456')
ON DUPLICATE KEY UPDATE `nickname` = VALUES(`nickname`);
