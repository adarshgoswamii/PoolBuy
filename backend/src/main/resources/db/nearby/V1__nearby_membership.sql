CREATE TABLE poolbuy_nearby.membership (
    member_id uuid NOT NULL,
    zone varchar(7) NOT NULL CHECK (zone ~ '^[A-Z]{2}-[A-Z0-9]{2,4}$'),
    item varchar(80) NOT NULL CHECK (btrim(item) <> ''),
    period varchar(8) NOT NULL CHECK (period IN ('now', 'soon', 'later', 'research')),
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, zone, item, period)
);

CREATE INDEX membership_group_idx ON poolbuy_nearby.membership
    (zone, item, period, expires_at) INCLUDE (member_id);
CREATE INDEX membership_expiry_idx ON poolbuy_nearby.membership (expires_at);
