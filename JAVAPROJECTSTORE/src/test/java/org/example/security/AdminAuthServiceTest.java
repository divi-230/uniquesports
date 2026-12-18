package org.example.security;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AdminAuthServiceTest {
    @Test
    void acceptsConfiguredEmailAndPhoneWithPassword() throws Exception {
        AdminAuthService service = new AdminAuthService(
                "owner@example.test, second-owner@example.test",
                "+1 (202) 555-0100, +1 (202) 555-0101",
                passwordHash("correct horse battery staple"));

        service.authenticate("second-owner@example.test", "correct horse battery staple", "127.0.0.1");
        service.authenticate("+1 202 555 0101", "correct horse battery staple", "127.0.0.1");

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.authenticate("second-owner@example.test", "incorrect password", "127.0.0.1"));
        assertEquals(HttpStatus.UNAUTHORIZED, exception.getStatusCode());
    }

    @Test
    void adminEndpointsRequireSessionAndCsrfForChanges() throws Exception {
        AdminSessionInterceptor interceptor = new AdminSessionInterceptor();
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        request.setMethod("GET");
        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(401, response.getStatus());

        request = new MockHttpServletRequest();
        response = new MockHttpServletResponse();
        request.setMethod("POST");
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(AdminSessionInterceptor.AUTHENTICATED_ATTRIBUTE, true);
        session.setAttribute(AdminSessionInterceptor.CSRF_ATTRIBUTE, "session-token");
        request.setSession(session);
        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(403, response.getStatus());

        request.addHeader("X-Admin-CSRF", "session-token");
        assertTrue(interceptor.preHandle(request, new MockHttpServletResponse(), new Object()));
    }

    private static String passwordHash(String password) throws Exception {
        byte[] salt = "sixteen-byte-salt".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 600_000, 256);
        byte[] hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        spec.clearPassword();
        return "pbkdf2$600000$" + Base64.getEncoder().encodeToString(salt)
                + "$" + Base64.getEncoder().encodeToString(hash);
    }
}
