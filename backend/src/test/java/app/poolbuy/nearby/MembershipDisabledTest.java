package app.poolbuy.nearby;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MembershipDisabledTest {
    @Autowired ApplicationContext context;
    @Autowired MockMvc mvc;

    @Test
    void defaultProfileRegistersNoMembershipServiceOrController() throws Exception {
        assertTrue(context.getBeansOfType(NearbyController.class).isEmpty());
        assertTrue(context.getBeansOfType(NearbyMembership.class).isEmpty());
        for (String action : new String[]{"join", "leave", "status"}) {
            mvc.perform(post("/api/v1/nearby/" + action).contentType("application/json").content("{}"))
                    .andExpect(status().isForbidden());
        }
    }
}
