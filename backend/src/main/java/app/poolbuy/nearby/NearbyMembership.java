package app.poolbuy.nearby;

import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Internal only. The caller supplies a server-issued anonymous identity and a catalog item. */
@Service
@Profile("nearby")
public class NearbyMembership {
    private final JdbcTemplate jdbc;

    public NearbyMembership(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Group(String zone, String item, String period) {
        public Group {
            zone = Objects.requireNonNull(zone).strip().toUpperCase(Locale.ROOT);
            if (zone.matches("[1-9][0-9]{5}")) zone = "IN-" + zone.substring(0, 3);
            if (!zone.matches("[A-Z]{2}-[A-Z0-9]{2,4}") || item == null || item.isBlank()
                    || !item.equals(item.strip()) || item.length() > 80
                    || !Set.of("now", "soon", "later", "research").contains(period)) {
                throw new IllegalArgumentException("Invalid group");
            }
        }
    }

    public record Status(boolean joined, Long visibleCount, boolean quoteReady) {}

    @Transactional
    public Status join(UUID member, Group group) {
        jdbc.update("""
                INSERT INTO poolbuy_nearby.membership AS m (member_id, zone, item, period, expires_at)
                VALUES (?, ?, ?, ?, statement_timestamp() + interval '24 hours')
                ON CONFLICT (member_id, zone, item, period) DO UPDATE
                    SET expires_at = greatest(m.expires_at, excluded.expires_at)
                """, Objects.requireNonNull(member), group.zone(), group.item(), group.period());
        return status(member, group);
    }

    @Transactional
    public Status leave(UUID member, Group group) {
        jdbc.update("""
                DELETE FROM poolbuy_nearby.membership
                WHERE member_id = ? AND zone = ? AND item = ? AND period = ?
                """, Objects.requireNonNull(member), group.zone(), group.item(), group.period());
        return status(member, group);
    }

    @Transactional(readOnly = true)
    public Status status(UUID member, Group group) {
        return jdbc.queryForObject("""
                SELECT count(*) AS members, coalesce(bool_or(member_id = ?), false) AS joined
                FROM poolbuy_nearby.membership
                WHERE zone = ? AND item = ? AND period = ? AND expires_at > statement_timestamp()
                """, (rs, index) -> {
                    long count = rs.getLong("members");
                    boolean joined = rs.getBoolean("joined");
                    return new Status(joined, count >= 3 ? count : null, joined && count >= 5);
                }, Objects.requireNonNull(member), group.zone(), group.item(), group.period());
    }

    @Transactional
    public int pruneExpired() {
        return jdbc.update("""
                WITH expired AS (
                    SELECT member_id, zone, item, period FROM poolbuy_nearby.membership
                    WHERE expires_at <= statement_timestamp()
                    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
                )
                DELETE FROM poolbuy_nearby.membership USING expired
                WHERE (membership.member_id, membership.zone, membership.item, membership.period)
                    = (expired.member_id, expired.zone, expired.item, expired.period)
                """);
    }
}
