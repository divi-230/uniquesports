package org.example.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CheckoutRequest(
        @NotBlank String customerName,
        @NotBlank @Email String customerEmail,
        @NotBlank @Pattern(regexp = "^(\\+91[ -]?)?[6-9][0-9]{4}[ -]?[0-9]{5}$", message = "must be a valid 10-digit mobile number") String customerPhone,
        @NotBlank @Size(min = 10, max = 500) String deliveryAddress,
        @NotBlank @Pattern(regexp = "^[A-Za-z .'-]{2,120}$", message = "must contain letters only") String city,
        @NotBlank @Size(max = 120) String state,
        @NotBlank @Pattern(regexp = "^[1-9][0-9]{5}$", message = "must be a valid 6-digit PIN code") String postalCode,
        @NotBlank @Size(max = 80) String country,
        @NotNull PaymentMethod paymentMethod,
        String couponCode,
        @NotEmpty List<@Valid Item> items
) {
    public record Item(@NotNull Long productId, @Positive int quantity) {
    }
}