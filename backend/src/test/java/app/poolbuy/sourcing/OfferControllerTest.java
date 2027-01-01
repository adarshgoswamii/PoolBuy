package app.poolbuy.sourcing;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class OfferControllerTest {
    private static final String REQUEST = """
            {"productId":7,"quantity":20,"budgetPaise":201,"verifiedOnly":false}""";
    private static final String ROW = """
            {"id":7,"price":0.1001,"min":10,"capacity":20,"unit":"pieces"}""";
    private static final String SNAPSHOT = "{\"offers\":[" + ROW + "]}";
    private static final AtomicReference<String> reply = new AtomicReference<>();
    private static final AtomicInteger calls = new AtomicInteger();
    private static HttpServer server;

    @Autowired MockMvc mvc;

    @DynamicPropertySource
    static void origin(DynamicPropertyRegistry properties) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/index.php", exchange -> {
            try (exchange) {
                calls.incrementAndGet();
                if (!"GET".equals(exchange.getRequestMethod())
                        || !"route=extension/poolbuy/pool.sourcing&language=en-gb".equals(exchange.getRequestURI().getRawQuery())
                        || exchange.getRequestHeaders().containsKey("Authorization")
                        || exchange.getRequestHeaders().containsKey("Cookie")) {
                    exchange.sendResponseHeaders(403, -1);
                    return;
                }
                if ("redirect".equals(reply.get())) {
                    exchange.getResponseHeaders().set("Location", "/index.php");
                    exchange.sendResponseHeaders(302, -1);
                    return;
                }
                if ("offline".equals(reply.get())) {
                    exchange.sendResponseHeaders(503, -1);
                    return;
                }
                byte[] bytes = reply.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
        server.start();
        properties.add("poolbuy.store-origin", () -> "http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterAll
    static void close() {
        if (server != null) server.stop(0);
    }

    @BeforeEach
    void reset() {
        reply.set(SNAPSHOT);
        calls.set(0);
    }

    private ResultActions check(String json) throws Exception {
        return mvc.perform(post("/api/v1/offers/check").contentType("application/json")
                .header("Authorization", "demo").header("Cookie", "test=demo").content(json));
    }

    private static final String COMPARE = """
            {"productIds":[8,7],"quantity":20,"budgetPaise":201,"verifiedOnly":false}""";
    private static final String SECOND = """
            {"id":8,"title":"Steel bottle","price":0.09,"min":10,"capacity":19,"unit":"pieces","verifiedSeller":true}""";

    private ResultActions compare(String json) throws Exception {
        return mvc.perform(post("/api/v1/offers/compare").contentType("application/json")
                .header("Authorization", "demo").header("Cookie", "test=demo").content(json));
    }

    @Test
    void comparisonRechecksAllOffersFromOneSnapshotInRequestOrder() throws Exception {
        reply.set("{\"offers\":[" + ROW + "," + SECOND + "]}");
        compare(COMPARE).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.sameSellingUnit").value(true))
                .andExpect(jsonPath("$.offers.length()").value(2))
                .andExpect(jsonPath("$.offers[0].productId").value(8))
                .andExpect(jsonPath("$.offers[0].totalPaise").value(180))
                .andExpect(jsonPath("$.offers[0].eligible").value(false))
                .andExpect(jsonPath("$.offers[0].reasons[0]").value("INSUFFICIENT_CAPACITY"))
                .andExpect(jsonPath("$.offers[0].sellerVerification").value("VERIFIED"))
                .andExpect(jsonPath("$.offers[1].productId").value(7))
                .andExpect(jsonPath("$.offers[1].totalPaise").value(201))
                .andExpect(jsonPath("$.offers[1].eligible").value(true));
        assertEquals(1,calls.get());
        reply.set("{\"offers\":[" + ROW.replace("0.1001","0.1006") + ","
                + SECOND.replace("pieces","boxes").replace("19","20") + "]}");
        compare(COMPARE.replace("false","true")).andExpect(status().isOk())
                .andExpect(jsonPath("$.sameSellingUnit").value(false))
                .andExpect(jsonPath("$.offers[0].eligible").value(true))
                .andExpect(jsonPath("$.offers[0].unit").value("boxes"))
                .andExpect(jsonPath("$.offers[1].totalPaise").value(202))
                .andExpect(jsonPath("$.offers[1].reasons[0]").value("SELLER_VERIFICATION_REQUIRED"))
                .andExpect(jsonPath("$.offers[1].reasons[1]").value("OVER_BUDGET"));
        assertEquals(2,calls.get());
    }

    @ParameterizedTest
    @ValueSource(strings={"[]","[7]","[7,7]","[7,0]","[7,-1]","[7,null]","[7,1.5]",
            "[7,\"8\"]","[7,8,9,10,11,12]","null"})
    void rejectsInvalidShortlistsWithoutCallingStore(String ids) throws Exception {
        compare(COMPARE.replace("[8,7]",ids)).andExpect(status().isBadRequest());
        assertEquals(0,calls.get());
    }

    @Test
    void fiveOfferComparisonMakesOneCatalogRequest() throws Exception {
        var rows = java.util.stream.IntStream.rangeClosed(7,11)
                .mapToObj(id -> ROW.replace("\"id\":7","\"id\":" + id))
                .collect(java.util.stream.Collectors.joining(","));
        reply.set("{\"offers\":[" + rows + "]}");
        compare(COMPARE.replace("[8,7]","[11,10,9,8,7]"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.offers.length()").value(5))
                .andExpect(jsonPath("$.offers[0].productId").value(11))
                .andExpect(jsonPath("$.offers[4].productId").value(7));
        assertEquals(1,calls.get());
    }

    @Test
    void overflowingOneLineRefusesTheEntireComparison() throws Exception {
        reply.set("{\"offers\":[" + ROW + "," + SECOND.replace("0.09","9999999999") + "]}");
        compare(COMPARE.replace(":20,",":1000,")).andExpect(status().isUnprocessableEntity());
        assertEquals(1,calls.get());
    }

    @Test
    void rejectsExtraComparisonFieldsAndInvalidBudget() throws Exception {
        compare(COMPARE.replace("{","{\"price\":1,")).andExpect(status().isBadRequest());
        compare(COMPARE.replace("201","9007199254740992")).andExpect(status().isBadRequest());
        compare(COMPARE.replace("true","false") + "{}").andExpect(status().isBadRequest());
        assertEquals(0,calls.get());
    }

    @Test
    void comparisonNeverReturnsPartialOrStaleResults() throws Exception {
        compare(COMPARE).andExpect(status().isNotFound());
        reply.set("{\"offers\":[" + ROW + "," + SECOND + "]}");
        compare(COMPARE).andExpect(status().isOk());
        for (String broken : new String[]{"offline","redirect","{}", "{\"offers\":[" + ROW + "," + SECOND + "," + SECOND + "]}",
                "{\"offers\":[" + ROW + "," + SECOND.replace("0.09","0") + "]}"}) {
            reply.set(broken);
            compare(COMPARE).andExpect(status().isServiceUnavailable()).andExpect(content().string(""));
        }
        reply.set(SNAPSHOT);
        compare(COMPARE).andExpect(status().isNotFound());
        assertEquals(8,calls.get());
    }

    @Test
    void refreshesPriceAndRoundsOnlyOnce() throws Exception {
        check(REQUEST).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.totalPaise").value(201)).andExpect(jsonPath("$.eligible").value(true))
                .andExpect(jsonPath("$.reasons").isEmpty()).andExpect(jsonPath("$.sellerVerification").value("UNKNOWN"));
        reply.set(SNAPSHOT.replace("0.1001", "225"));
        check(REQUEST).andExpect(status().isOk()).andExpect(jsonPath("$.totalPaise").value(450000))
                .andExpect(jsonPath("$.reasons[0]").value("OVER_BUDGET"));
        assertEquals(2, calls.get());
    }

    @Test
    void rejectsUnknownVerificationAndChecksBothBounds() throws Exception {
        check(REQUEST.replace("false","true")).andExpect(status().isOk())
                .andExpect(jsonPath("$.eligible").value(false))
                .andExpect(jsonPath("$.reasons[0]").value("SELLER_VERIFICATION_REQUIRED"));
        check(REQUEST.replace(":20,",":21,")).andExpect(jsonPath("$.reasons[0]").value("INSUFFICIENT_CAPACITY"));
        check(REQUEST.replace(":20,",":9,")).andExpect(jsonPath("$.reasons[0]").value("BELOW_MINIMUM"));
    }

    @ParameterizedTest
    @ValueSource(strings={"0","-1","1.5","null","\"20\"","2147483648","true"})
    void rejectsBadQuantitiesBeforeFetching(String value) throws Exception {
        check(REQUEST.replace(":20,",":" + value + ",")).andExpect(status().isBadRequest());
        assertEquals(0, calls.get());
    }

    @Test
    void refusesCallerTermsDuplicatesAndUnsafeBudgets() throws Exception {
        for (String key : new String[]{"price","verified","capacity","productId","url"}) {
            check(REQUEST.replace("{","{\"" + key + "\":1,")).andExpect(status().isBadRequest());
        }
        check(REQUEST.replace("201","9007199254740992")).andExpect(status().isBadRequest());
        check(REQUEST + "{}").andExpect(status().isBadRequest());
        check("{}").andExpect(status().isBadRequest());
        assertEquals(0,calls.get());
    }

    @Test
    void trustsOnlyTheStoreBadge() throws Exception {
        var verified = REQUEST.replace("false","true");
        reply.set(SNAPSHOT.replace(ROW, ROW.replace("{","{\"verifiedSeller\":true,\"title\":\"Bottle\",")));
        check(verified).andExpect(status().isOk()).andExpect(jsonPath("$.eligible").value(true))
                .andExpect(jsonPath("$.sellerVerification").value("VERIFIED"));
        reply.set(SNAPSHOT.replace(ROW, ROW.replace("{","{\"verifiedSeller\":false,\"gstVerified\":true,")));
        check(verified).andExpect(status().isOk()).andExpect(jsonPath("$.eligible").value(false))
                .andExpect(jsonPath("$.sellerVerification").value("UNVERIFIED"));
        reply.set(SNAPSHOT.replace(ROW, ROW.replace("{","{\"verifiedSeller\":\"true\",")));
        check(verified).andExpect(status().isServiceUnavailable());
        check(REQUEST.replace("{","{\"verifiedSeller\":true,")).andExpect(status().isBadRequest());
    }

    @Test
    void missingOrExpired() throws Exception {
        check(REQUEST.replace(":7,",":8,")).andExpect(status().isNotFound());
        reply.set("{\"offers\":[]}");
        check(REQUEST).andExpect(status().isNotFound());
    }

    @Test
    void unsafeLineTotal() throws Exception {
        reply.set(SNAPSHOT.replace("0.1001","9999999999"));
        check(REQUEST.replace(":20,",":1000,")).andExpect(status().isUnprocessableEntity());
    }

    @Test
    void neverReturnsStaleOrMalformedTerms() throws Exception {
        check(REQUEST).andExpect(status().isOk());
        for (String broken : new String[]{"offline","redirect","<html>","{}","",SNAPSHOT + "{}",
                SNAPSHOT.replace(ROW,ROW + "," + ROW), SNAPSHOT.replace("0.1001","0"),
                SNAPSHOT.replace("0.1001","1.23456"), SNAPSHOT.replace(":20,",":3,")}) {
            reply.set(broken);
            check(REQUEST).andExpect(status().isServiceUnavailable()).andExpect(content().string(""));
        }
        assertEquals(11, calls.get());
    }
}
