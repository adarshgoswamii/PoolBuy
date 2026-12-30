package app.poolbuy.nearby;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.nio.file.Files;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${NEARBY_TEST_PORT}/nearby_test",
        "spring.datasource.username=nearby_test",
        "spring.datasource.password=temporary_ci_only"
})
@AutoConfigureMockMvc
@ActiveProfiles({"nearby", "membership-api"})
class NearbyApiIT {
    private static final String ISSUER = "https://issuer.example.invalid";
    private static final String GROUP = """
            {"zone":"226001","item":"Tata","period":"now"}""";
    private static KeyPair keys;

    @Autowired MockMvc mvc;

    @DynamicPropertySource
    static void issuer(DynamicPropertyRegistry properties) throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        keys = generator.generateKeyPair();
        var pem = Files.createTempFile("buyer-public-", ".pem");
        pem.toFile().deleteOnExit();
        Files.writeString(pem, "-----BEGIN PUBLIC KEY-----\n"
                + Base64.getMimeEncoder().encodeToString(keys.getPublic().getEncoded())
                + "\n-----END PUBLIC KEY-----\n");
        properties.add("poolbuy.buyer.public-key", () -> pem.toUri().toString());
        properties.add("poolbuy.buyer.issuer", () -> ISSUER);
    }

    private JWTClaimsSet.Builder claims(String scope) {
        return new JWTClaimsSet.Builder().issuer(ISSUER).subject(UUID.randomUUID().toString())
                .audience("poolbuy-nearby").expirationTime(Date.from(Instant.now().plusSeconds(300)))
                .claim("scope", scope);
    }

    private String sign(JWTClaimsSet.Builder claims, KeyPair pair) throws Exception {
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims.build());
        jwt.sign(new RSASSASigner(pair.getPrivate()));
        return jwt.serialize();
    }

    private ResultActions call(String route, String token, String body) throws Exception {
        var request = post("/api/v1/nearby/" + route).contentType("application/json").content(body);
        if (token != null) request.header("Authorization", "Bearer " + token);
        return mvc.perform(request);
    }

    @Test
    void requiresValidBuyerCredentials() throws Exception {
        call("join", null, GROUP).andExpect(status().isUnauthorized());
        String scope = "nearby.write";
        for (var invalid : new JWTClaimsSet.Builder[]{
                claims(scope).issuer("https://other.example.invalid"),
                claims(scope).audience("other"), claims(scope).subject("abc"),
                claims(scope).expirationTime(null), claims(scope).expirationTime(new Date(0))}) {
            call("join", sign(invalid, keys), GROUP).andExpect(status().isUnauthorized());
        }
        var other = KeyPairGenerator.getInstance("RSA").generateKeyPair();
        call("join", sign(claims(scope), other), GROUP).andExpect(status().isUnauthorized());
    }

    @Test
    void enforcesScopesAndSelection() throws Exception {
        var reader = sign(claims("nearby.read"), keys);
        var writer = sign(claims("nearby.write"), keys);
        call("join", reader, GROUP).andExpect(status().isForbidden());
        call("leave", reader, GROUP).andExpect(status().isForbidden());
        call("status", writer, GROUP).andExpect(status().isForbidden());
        for (String invalid : new String[]{GROUP.replace("Tata","Unknown"), GROUP.replace("now","never"),
                GROUP.replace("226001","12345"), GROUP.replace("{","{\"memberId\":\"other\","), "{}"}) {
            call("join", writer, invalid).andExpect(status().isBadRequest());
        }
    }

    @Test
    void keepsMembershipPrivateAndIndependentOfBrowserSessions() throws Exception {
        var id = UUID.randomUUID().toString();
        var writer = sign(claims("nearby.write").subject(id), keys);
        var reader = sign(claims("nearby.read").subject(id), keys);
        var other = sign(claims("nearby.read nearby.write"), keys);
        try {
            for (int i = 0; i < 2; i++) {
                call("join", writer, GROUP).andExpect(status().isOk())
                        .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                        .andExpect(jsonPath("$.joined").value(true)).andExpect(jsonPath("$.visibleCount").isEmpty())
                        .andExpect(jsonPath("$.quoteReady").value(false)).andExpect(jsonPath("$.memberId").doesNotExist());
            }
            call("leave", other, GROUP).andExpect(jsonPath("$.joined").value(false));
            call("status", reader, GROUP.replace("226001","IN-226")).andExpect(jsonPath("$.joined").value(true));
            call("leave", writer, GROUP).andExpect(jsonPath("$.joined").value(false));
            call("status", reader, GROUP).andExpect(jsonPath("$.joined").value(false));
        } finally {
            call("leave", writer, GROUP);
        }
    }
}
