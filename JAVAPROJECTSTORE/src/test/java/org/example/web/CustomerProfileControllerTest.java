package org.example.web;

import org.example.model.CustomerAccount;
import org.example.repository.CustomerAccountRepository;
import org.example.security.CustomerAuthService;
import org.example.security.CustomerSessionInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CustomerProfileControllerTest {
    @Test
    void profileDetailsCanBeAddedAfterRegistration() {
        CustomerAccountRepository accounts = mock(CustomerAccountRepository.class);
        CustomerAccount account = new CustomerAccount("player@example.test", "Player", "password-hash");
        when(accounts.findById(7L)).thenReturn(java.util.Optional.of(account));
        when(accounts.save(account)).thenReturn(account);
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(CustomerSessionInterceptor.ACCOUNT_ID_ATTRIBUTE, 7L);
        request.setSession(session);
        var profile = new CustomerAuthController(mock(CustomerAuthService.class), accounts);

        CustomerAuthController.CustomerProfileView result = profile.updateProfile(
                new CustomerAuthController.CustomerProfileRequest(
                        "Player Name", "9876543210", "12 Cricket Lane", "Pune",
                        "Maharashtra", "411001", "India"),
                request);

        assertEquals("Player Name", result.name());
        assertEquals("9876543210", result.phone());
        assertEquals("12 Cricket Lane", result.deliveryAddress());
        assertEquals("Pune", result.city());
        verify(accounts).save(account);
    }
}
