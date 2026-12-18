package org.example.web;

import org.example.model.StoreOrder;
import org.example.repository.StoreOrderRepository;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/admin/orders")
public class AdminOrderController {
    private final StoreOrderRepository orders;

    public AdminOrderController(StoreOrderRepository orders) {
        this.orders = orders;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<AdminOrderView> getOrders() {
        return orders.findAll(Sort.by(Sort.Direction.DESC, "createdAt")).stream()
                .map(AdminOrderView::from).toList();
    }

    @PostMapping("/{id}/approve")
    @Transactional
    public AdminOrderView approve(@PathVariable Long id) {
        StoreOrder order = orders.findByIdForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found."));
        if (!"PENDING".equals(order.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only pending orders can be approved.");
        }
        order.setStatus("CONFIRMED");
        return AdminOrderView.from(orders.save(order));
    }

    public record AdminOrderView(
            Long id,
            String customerName,
            String customerEmail,
            String customerPhone,
            String deliveryAddress,
            String city,
            String state,
            String postalCode,
            String country,
            String paymentMethod,
            String status,
            BigDecimal subtotal,
            BigDecimal discount,
            BigDecimal total,
            String couponCode,
            Instant createdAt,
            List<StoreController.ItemView> items) {

        static AdminOrderView from(StoreOrder order) {
            return new AdminOrderView(
                    order.getId(),
                    order.getCustomerName(),
                    order.getCustomerEmail(),
                    order.getCustomerPhone(),
                    order.getDeliveryAddress(),
                    order.getCity(),
                    order.getState(),
                    order.getPostalCode(),
                    order.getCountry(),
                    order.getPaymentMethod().name(),
                    order.getStatus(),
                    order.getSubtotal(),
                    order.getDiscount(),
                    order.getTotal(),
                    order.getCouponCode(),
                    order.getCreatedAt(),
                    order.getItems().stream().map(StoreController.ItemView::from).toList());
        }
    }
}
