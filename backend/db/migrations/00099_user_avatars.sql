-- +goose Up
-- The face a member of a company chose (docs/contracts/avatars-v1.md): one of the gallery (`face`, a file of the pages)
-- or one made by pieces (`recipe`, to change it later, and `picture`, what everybody sees). No row means the initials.
-- Never for candidates: only the company routes read or write it. It goes with the account.
CREATE TABLE user_avatars (
    user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    background text NOT NULL CHECK (background ~ '^[a-z]{3,12}$'),
    face       text CHECK (face ~ '^[a-z0-9-]{1,40}$'),
    recipe     jsonb CHECK (jsonb_typeof(recipe) = 'object'),
    picture    bytea CHECK (octet_length(picture) BETWEEN 1 AND 400000),
    version    text CHECK (version ~ '^[0-9a-f]{16}$'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT user_avatars_one_kind CHECK (
        (face IS NOT NULL AND recipe IS NULL AND picture IS NULL AND version IS NULL)
        OR (face IS NULL AND recipe IS NOT NULL AND picture IS NOT NULL AND version IS NOT NULL))
);

-- +goose Down
DROP TABLE user_avatars;
