package app.poolbuy.nearby;

import java.io.IOException;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.converter.RsaKeyConverters;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;

@Configuration(proxyBeanMethods = false)
class BuyerSecurity {
    // Public estimates have no user state. All other routes require an explicit chain.
    @Bean
    SecurityFilterChain estimates(HttpSecurity http) throws Exception {
        return http.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(c -> c.ignoringRequestMatchers("/api/v1/offers/check", "/api/v1/offers/compare"))
                .authorizeHttpRequests(a -> a
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/openapi.json").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/offers/check", "/api/v1/offers/compare").permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @Bean
    @Order(1)
    @Profile("nearby & membership-api")
    SecurityFilterChain buyers(HttpSecurity http, JwtDecoder decoder) throws Exception {
        // No cookies or session credentials are accepted by this bearer-only chain.
        return http.securityMatcher("/api/v1/nearby/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(c -> c.disable())
                .authorizeHttpRequests(a -> a
                        .requestMatchers(HttpMethod.POST, "/api/v1/nearby/status").hasAuthority("SCOPE_nearby.read")
                        .requestMatchers(HttpMethod.POST, "/api/v1/nearby/join", "/api/v1/nearby/leave")
                            .hasAuthority("SCOPE_nearby.write")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(o -> o.jwt(j -> j.decoder(decoder))).build();
    }

    @Bean
    @Profile("nearby & membership-api")
    JwtDecoder buyerDecoder(@Value("${poolbuy.buyer.public-key}") Resource publicKey,
                            @Value("${poolbuy.buyer.issuer}") String issuer) throws IOException {
        if (issuer.isBlank()) throw new IllegalArgumentException("Missing buyer issuer");
        try (var stream = publicKey.getInputStream()) {
            var decoder = NimbusJwtDecoder.withPublicKey(RsaKeyConverters.x509().convert(stream)).build();
            OAuth2TokenValidator<Jwt> claims = token -> {
                if (token.getExpiresAt() != null && token.getAudience() != null
                        && token.getAudience().contains("poolbuy-nearby") && validSubject(token.getSubject())) {
                    return OAuth2TokenValidatorResult.success();
                }
                return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
            };
            decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                    JwtValidators.createDefaultWithIssuer(issuer), claims));
            return decoder;
        }
    }

    private static boolean validSubject(String subject) {
        if (subject == null) return false;
        try {
            return UUID.fromString(subject).toString().equalsIgnoreCase(subject);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
