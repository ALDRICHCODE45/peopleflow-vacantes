-- name: ListCompanyAvatars :many
-- The faces of who works in the company now; whoever left, or chose none, is not here. `namesake` tells that somebody
-- else of the company has the same name, so the name alone does not say who it is.
SELECT u.id AS user_id, u.full_name, a.background, a.face, a.version,
    EXISTS (SELECT 1 FROM company_members om JOIN users o ON o.id = om.user_id AND o.deleted_at IS NULL
        WHERE om.company_id = m.company_id AND o.id <> u.id AND lower(btrim(o.full_name)) = lower(btrim(u.full_name))) AS namesake
FROM user_avatars a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
JOIN company_members m ON m.user_id = u.id AND m.company_id = sqlc.arg(company_id)
ORDER BY u.full_name, u.id;

-- name: GetUserAvatar :one
SELECT background, face, recipe, version FROM user_avatars WHERE user_id = sqlc.arg(user_id);

-- name: GetCompanyAvatarPicture :one
SELECT a.picture, a.version
FROM user_avatars a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
JOIN company_members m ON m.user_id = u.id AND m.company_id = sqlc.arg(company_id)
WHERE a.user_id = sqlc.arg(user_id) AND a.picture IS NOT NULL;

-- name: UpsertUserAvatar :exec
INSERT INTO user_avatars (user_id, background, face, recipe, picture, version)
VALUES (sqlc.arg(user_id), sqlc.arg(background), sqlc.narg(face), sqlc.narg(recipe), sqlc.narg(picture), sqlc.narg(version))
ON CONFLICT (user_id) DO UPDATE SET background = EXCLUDED.background, face = EXCLUDED.face, recipe = EXCLUDED.recipe,
    picture = EXCLUDED.picture, version = EXCLUDED.version, updated_at = now();

-- name: DeleteUserAvatar :exec
DELETE FROM user_avatars WHERE user_id = sqlc.arg(user_id);
