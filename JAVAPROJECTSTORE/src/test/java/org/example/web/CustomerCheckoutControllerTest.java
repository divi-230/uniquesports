package org.example.web;

import org.example.model.CustomerAccount;
import org.example.model.Product;
import org.example.model.StoreOrder;
import org.example.repository.CustomerAccountRepository;
import org.example.repository.ProductRepository;
import org.example.repository.StoreOrderRepository;
import org.example.security.CustomerSessionInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CustomerCheckoutControllerTest {
    @Test
    void checkoutUsesTheSignedInAccountInsteadOfSubmittedIdentity() {
        ProductRepository products = mock(ProductRepository.class);
        StoreOrderRepository orders = mock(StoreOrderRepository.class);
        CustomerAccountRepository accounts = mock(CustomerAccountRepository.class);
        CustomerAccount account = new CustomerAccount("member@example.test", "Account Name", "hash");
        Product product = mock(Product.class);
        when(accounts.findById(99L)).thenReturn(Optional.of(account));
        when(products.findByIdForUpdate(1L)).thenReturn(Optional.of(product));
        when(product.getName()).thenReturn("Cricket Bats");
        when(product.getId()).thenReturn(1L);
        when(product.getStock()).thenReturn(3);
        when(product.getPrice()).thenReturn(BigDecimal.valueOf(100));
        when(orders.save(any(StoreOrder.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var request = new org.springframework.mock.web.MockHttpServletRequest();
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(CustomerSessionInterceptor.ACCOUNT_ID_ATTRIBUTE, 99L);
        request.setSession(session);
        CheckoutRequest checkout = new CheckoutRequest(
                "Impostor", "other@example.test", "1234567890", "1 Main Street",
                "City", "State", "12345", "India", PaymentMethod.CASH_ON_DELIVERY,
                null, java.util.List.of(new CheckoutRequest.Item(1L, 1)));

        new StoreController(products, orders, accounts).checkout(checkout, request);

        var captor = org.mockito.ArgumentCaptor.forClass(StoreOrder.class);
        verify(orders).save(captor.capture());
        StoreOrder savedOrder = captor.getValue();
        assertSame(account, savedOrder.getCustomerAccount());
        assertEquals("Account Name", savedOrder.getCustomerName());
        assertEquals("member@example.test", savedOrder.getCustomerEmail());
    }
}
