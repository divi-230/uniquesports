package org.example.web;

import org.example.model.CustomerAccount;
import org.example.repository.CustomerAccountRepository;
import org.example.security.AdminAuthService;
import org.example.security.CustomerAuthService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ConcurrentLoginSessionTest {
    @Test
    void customerSessionIsAvailableInAnotherTabOfTheSameBrowser() {
        CustomerAuthService auth = mock(CustomerAuthService.class);
        CustomerAccount account = customer(1L, "player@example.test");
        CustomerAccountRepository accounts = mock(CustomerAccountRepository.class);
        when(auth.authenticate("player@example.test", "password-one", "203.0.113.1")).thenReturn(account);
        when(auth.newCsrfToken()).thenReturn("csrf-token");
        when(accounts.findById(1L)).thenReturn(Optional.of(account));
        CustomerAuthController controller = new CustomerAuthController(auth, accounts);

        MockHttpServletRequest firstTab = client("203.0.113.1");
        controller.login(new CustomerAuthController.CustomerLoginRequest("player@example.test", "password-one"),
                firstTab, new MockHttpServletResponse());
        MockHttpServletRequest secondTab = client("203.0.113.1");
        secondTab.setSession(firstTab.getSession(false));

        CustomerAuthController.CustomerSessionView session =
                controller.session(secondTab, new MockHttpServletResponse());

        assertEquals("player@example.test", session.email());
        assertEquals("csrf-token", session.csrfToken());
        assertEquals(firstTab.getSession(false), secondTab.getSession(false));

        controller.logout(firstTab);
        secondTab.setSession(null);
        assertThrows(ResponseStatusException.class,
                () -> controller.session(secondTab, new MockHttpServletResponse()));
    }

    @Test
    void separateBrowsersKeepIndependentCustomerSessions() {
        CustomerAuthService auth = mock(CustomerAuthService.class);
        CustomerAccount firstAccount = customer(2L, "first@example.test");
        CustomerAccount secondAccount = customer(3L, "second@example.test");
        CustomerAccountRepository accounts = mock(CustomerAccountRepository.class);
        when(auth.authenticate("first@example.test", "password-one", "203.0.113.2")).thenReturn(firstAccount);
        when(auth.authenticate("second@example.test", "password-two", "203.0.113.3")).thenReturn(secondAccount);
        when(auth.newCsrfToken()).thenReturn("csrf-one", "csrf-two");
        when(accounts.findById(2L)).thenReturn(Optional.of(firstAccount));
        when(accounts.findById(3L)).thenReturn(Optional.of(secondAccount));
        CustomerAuthController controller = new CustomerAuthController(auth, accounts);

        MockHttpServletRequest firstBrowser = client("203.0.113.2");
        MockHttpServletRequest secondBrowser = client("203.0.113.3");
        controller.login(new CustomerAuthController.CustomerLoginRequest("first@example.test", "password-one"),
                firstBrowser, new MockHttpServletResponse());
        controller.login(new CustomerAuthController.CustomerLoginRequest("second@example.test", "password-two"),
                secondBrowser, new MockHttpServletResponse());

        assertNotSame(firstBrowser.getSession(false), secondBrowser.getSession(false));
        assertEquals("first@example.test",
                controller.session(firstBrowser, new MockHttpServletResponse()).email());
        assertEquals("second@example.test",
                controller.session(secondBrowser, new MockHttpServletResponse()).email());
    }

    @Test
    void adminSessionsRemainIndependentAcrossBrowsers() {
        AdminAuthService auth = mock(AdminAuthService.class);
        when(auth.newCsrfToken()).thenReturn("admin-one", "admin-two");
        AdminAuthController controller = new AdminAuthController(auth);
        MockHttpServletRequest firstBrowser = client("203.0.113.4");
        MockHttpServletRequest secondBrowser = client("203.0.113.5");
        AdminAuthController.AdminLoginRequest credentials =
                new AdminAuthController.AdminLoginRequest("admin@example.test", "admin-password");

        controller.login(credentials, firstBrowser, new MockHttpServletResponse());
        controller.login(credentials, secondBrowser, new MockHttpServletResponse());

        assertNotSame(firstBrowser.getSession(false), secondBrowser.getSession(false));
        assertEquals("admin-one", controller.session(firstBrowser).csrfToken());
        assertEquals("admin-two", controller.session(secondBrowser).csrfToken());
    }

    private static CustomerAccount customer(long id, String email) {
        CustomerAccount account = new CustomerAccount(email, "Customer " + id, "password-hash");
        ReflectionTestUtils.setField(account, "id", id);
        return account;
    }

    private static MockHttpServletRequest client(String address) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(address);
        return request;
    }
}
