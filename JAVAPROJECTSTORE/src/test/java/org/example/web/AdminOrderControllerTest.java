package org.example.web;

import org.example.model.StoreOrder;
import org.example.repository.StoreOrderRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminOrderControllerTest {
    @Test
    void approvingPendingOrderConfirmsIt() {
        StoreOrderRepository repository = mock(StoreOrderRepository.class);
        StoreOrder order = new StoreOrder("Customer", "customer@example.test", "+1 202 555 0100",
                "10 Main Street", "Springfield", "State", "12345", "Country",
                PaymentMethod.CASH_ON_DELIVERY, BigDecimal.TEN, BigDecimal.ZERO,
                BigDecimal.TEN, null);
        when(repository.findByIdForUpdate(42L)).thenReturn(Optional.of(order));
        when(repository.save(order)).thenReturn(order);

        AdminOrderController.AdminOrderView result = new AdminOrderController(repository).approve(42L);

        assertEquals("CONFIRMED", result.status());
        assertEquals("10 Main Street", result.deliveryAddress());
        verify(repository).save(order);
    }
}
