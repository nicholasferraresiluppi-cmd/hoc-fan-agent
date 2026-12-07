SELECT id, name, platform_id
FROM `house-of-creators-358213.postgres.public_creators`
WHERE platform_id IS NOT NULL
QUALIFY ROW_NUMBER() OVER (PARTITION BY platform_id ORDER BY deleted_at IS NOT NULL, id) = 1
