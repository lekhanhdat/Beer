CREATE TABLE IF NOT EXISTS kho_bia (
    id smallint PRIMARY KEY CHECK (id = 1),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object')
);

INSERT INTO kho_bia (id, data)
VALUES (1, '{"version":3,"products":[],"transactions":[],"reviews":[]}')
ON CONFLICT (id) DO NOTHING;
