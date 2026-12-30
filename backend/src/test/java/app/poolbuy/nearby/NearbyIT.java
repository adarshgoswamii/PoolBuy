package app.poolbuy.nearby;

import app.poolbuy.nearby.NearbyMembership.Group;
import app.poolbuy.nearby.NearbyMembership.Status;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${NEARBY_TEST_PORT}/nearby_test",
        "spring.datasource.username=nearby_test",
        "spring.datasource.password=temporary_ci_only"
})
@ActiveProfiles("nearby")
class NearbyIT {
    @Autowired NearbyMembership nearby;
    @Autowired JdbcTemplate jdbc;

    private final UUID member = UUID.randomUUID();
    private final Group group = new Group("226001", "Tata " + UUID.randomUUID(), "now");

    @Test
    void coarsensPostcodesAndIsolatesWindowsItemsAndZones() {
        assertEquals("IN-226", group.zone());
        nearby.join(member, group);
        assertTrue(nearby.status(member, new Group(" in-226 ", group.item(), "now")).joined());
        assertFalse(nearby.status(member, new Group("226999", group.item(), "soon")).joined());
        assertFalse(nearby.status(member, new Group("227001", group.item(), "now")).joined());
        assertFalse(nearby.status(member, new Group("226001", "Laptop", "now")).joined());
        assertThrows(IllegalArgumentException.class, () -> new Group("12345", "Tata", "now"));
        assertThrows(IllegalArgumentException.class, () -> new Group("226001", "Tata", "never"));
    }

    @Test
    void hidesSmallCountsAndGatesQuotesOnMembership() {
        assertEquals(new Status(false, null, false), nearby.status(member, group));
        assertEquals(new Status(true, null, false), nearby.join(member, group));
        assertNull(nearby.join(UUID.randomUUID(), group).visibleCount());
        assertEquals(new Status(true, 3L, false), nearby.join(UUID.randomUUID(), group));
        assertFalse(nearby.join(UUID.randomUUID(), group).quoteReady());
        assertTrue(nearby.join(UUID.randomUUID(), group).quoteReady());
        assertEquals(new Status(false, 5L, false), nearby.status(UUID.randomUUID(), group));
        assertEquals(new Status(true, 5L, true), nearby.status(member, group));
        for (int i = 0; i < 2; i++) {
            assertEquals(new Status(false, 4L, false), nearby.leave(member, group));
        }
    }

    @Test
    void expiredRowsAreInvisibleEvenBeforeCleanupAndRenewForOneDay() {
        nearby.join(member, group);
        expire();
        assertEquals(new Status(false, null, false), nearby.status(member, group));
        assertTrue(nearby.join(member, group).joined());
        assertEquals(0, nearby.pruneExpired());
        assertTrue(Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT expires_at - now() BETWEEN interval '23 hours 59 minutes' AND interval '24 hours'
                FROM poolbuy_nearby.membership WHERE member_id = ?
                """, Boolean.class, member)));
        expire();
        assertEquals(1, nearby.pruneExpired());
        assertEquals(0, nearby.pruneExpired());
    }

    private void expire() {
        jdbc.update("UPDATE poolbuy_nearby.membership SET expires_at = now() WHERE member_id = ?", member);
    }

    @Test
    void simultaneousRetriesCountOncePerSession() throws Exception {
        var start = new CountDownLatch(1);
        var results = new ArrayList<Future<Status>>();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 24; i++) {
                UUID id = i < 16 ? member : UUID.randomUUID();
                results.add(executor.submit(() -> {
                    start.await();
                    return nearby.join(id, group);
                }));
            }
            start.countDown();
            for (var result : results) assertTrue(result.get(20, TimeUnit.SECONDS).joined());
        }
        assertEquals(new Status(true, 9L, true), nearby.status(member, group));
    }

    @Test
    void cleanupIsBoundedAndPreservesActiveRows() {
        nearby.join(member, group);
        jdbc.update("""
                INSERT INTO poolbuy_nearby.membership (member_id, zone, item, period, expires_at)
                SELECT gen_random_uuid(), 'IN-226', ?, 'now', now() FROM generate_series(1, 101)
                """, group.item());
        assertEquals(100, nearby.pruneExpired());
        assertEquals(1, nearby.pruneExpired());
        assertEquals(new Status(true, null, false), nearby.status(member, group));
    }
}
