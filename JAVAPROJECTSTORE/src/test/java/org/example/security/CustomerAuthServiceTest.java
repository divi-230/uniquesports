package org.example.security;

import org.example.model.CustomerAccount;
import org.example.repository.CustomerAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CustomerAuthServiceTest {
    @Test
    void duplicateEmailExplainsThatTheAccountAlreadyExists() {
        CustomerAccountRepository repository = mock(CustomerAccountRepository.class);
        when(repository.existsByEmailIgnoreCase("player@example.test")).thenReturn(true);
        CustomerAuthService service = new CustomerAuthService(repository);

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.register("Player", "player@example.test", "cricket-pass-123"));

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        assertEquals("An account with this email already exists.", exception.getReason());
    }

    @Test
    void registrationStoresAHashAndLoginChecksThePassword() {
        CustomerAccountRepository repository = mock(CustomerAccountRepository.class);
        when(repository.existsByEmailIgnoreCase("player@example.test")).thenReturn(false);
        when(repository.saveAndFlush(any(CustomerAccount.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        CustomerAuthService service = new CustomerAuthService(repository);

        CustomerAccount account = service.register("Player", "Player@Example.Test", "cricket-pass-123");

        assertEquals("player@example.test", account.getEmail());
        assertTrue(account.getPasswordHash().startsWith("pbkdf2$600000$"));
        assertFalse(account.getPasswordHash().contains("cricket-pass-123"));
        when(repository.findByEmailIgnoreCase("player@example.test")).thenReturn(Optional.of(account));
        assertEquals(account, service.authenticate("PLAYER@example.test", "cricket-pass-123", "127.0.0.1"));

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.authenticate("player@example.test", "incorrect-password", "127.0.0.1"));
        assertEquals(HttpStatus.UNAUTHORIZED, exception.getStatusCode());
    }

    @Test
    void customerOrderChangesRequireSessionAndCsrf() throws Exception {
        CustomerSessionInterceptor interceptor = new CustomerSessionInterceptor();
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        var response = new org.springframework.mock.web.MockHttpServletResponse();
        request.setMethod("POST");
        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(401, response.getStatus());

        request = new org.springframework.mock.web.MockHttpServletRequest();
        response = new org.springframework.mock.web.MockHttpServletResponse();
        request.setMethod("POST");
        var session = new org.springframework.mock.web.MockHttpSession();
        session.setAttribute(CustomerSessionInterceptor.ACCOUNT_ID_ATTRIBUTE, 12L);
        session.setAttribute(CustomerSessionInterceptor.CSRF_ATTRIBUTE, "customer-token");
        request.setSession(session);
        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(403, response.getStatus());

        request.addHeader("X-Customer-CSRF", "customer-token");
        assertTrue(interceptor.preHandle(request, new org.springframework.mock.web.MockHttpServletResponse(), new Object()));
    }
}
