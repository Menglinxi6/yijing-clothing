-- 只保留 17334358674，删掉其他用户（已修正字段名）
-- Navicat：yijing → yijing_clothing → 新建查询 → 运行
USE yijing_clothing;

SET @keep_phone = '17334358674';

INSERT INTO users (nickname, account, password, is_admin, status)
SELECT '管理员', @keep_phone, CONCAT('sms_admin_', UNIX_TIMESTAMP()), 1, 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.account = @keep_phone);

UPDATE users SET is_admin = 1, status = 1 WHERE account = @keep_phone;

SET @kid = (SELECT id FROM users WHERE account = @keep_phone LIMIT 1);

-- 帖子互动
DELETE pl FROM post_likes pl
LEFT JOIN posts p ON p.id = pl.post_id
WHERE pl.user_id <> @kid OR IFNULL(p.user_id, 0) <> @kid;

DELETE pf FROM post_favorites pf
LEFT JOIN posts p ON p.id = pf.post_id
WHERE pf.user_id <> @kid OR IFNULL(p.user_id, 0) <> @kid;

DELETE pc FROM post_comments pc
LEFT JOIN posts p ON p.id = pc.post_id
WHERE pc.user_id <> @kid OR IFNULL(p.user_id, 0) <> @kid;

DELETE FROM posts WHERE user_id <> @kid;

-- 消息
DELETE m FROM messages m
INNER JOIN conversations cv ON cv.id = m.conversation_id
WHERE cv.user_a <> @kid OR cv.user_b <> @kid OR m.sender_id <> @kid;

DELETE FROM conversation_hides WHERE user_id <> @kid;
DELETE FROM conversations WHERE user_a <> @kid OR user_b <> @kid;

-- 关注（字段是 following_id，不是 followee_id）
DELETE FROM follows WHERE follower_id <> @kid OR following_id <> @kid;

DELETE FROM user_addresses WHERE user_id <> @kid;
DELETE FROM user_profiles WHERE user_id <> @kid;
DELETE FROM clothes WHERE user_id <> @kid;
DELETE FROM analysis_records WHERE user_id <> @kid;
DELETE FROM user_roles WHERE user_id <> @kid;

DELETE mr FROM merchant_reviews mr
LEFT JOIN merchants m ON m.id = mr.merchant_id
WHERE mr.user_id <> @kid OR (m.user_id IS NOT NULL AND m.user_id <> @kid);

DELETE mw FROM merchant_works mw
INNER JOIN merchants m ON m.id = mw.merchant_id
WHERE m.user_id IS NOT NULL AND m.user_id <> @kid;

-- 预约表只有 user_id
DELETE FROM butler_appointments WHERE user_id <> @kid;

-- 订单字段是 user_id，不是 customer_id
DELETE o FROM orders o
LEFT JOIN merchants m ON m.id = o.merchant_id
WHERE o.user_id <> @kid OR (m.user_id IS NOT NULL AND m.user_id <> @kid);

UPDATE merchants SET user_id = NULL WHERE user_id IS NOT NULL AND user_id <> @kid;

DELETE FROM users WHERE id <> @kid;

SELECT id, nickname, account, is_admin, status AS '应只剩这一行' FROM users;
