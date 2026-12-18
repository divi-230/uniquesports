package org.example.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;
import org.example.model.CustomerAccount;
import org.example.repository.CustomerAccountRepository;
import org.example.security.CustomerAuthService;
import org.example.security.CustomerSessionInterceptor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/customer")
public class CustomerAuthController {
    private final CustomerAuthService customerAuth;
    private final CustomerAccountRepository accounts;

    public CustomerAuthController(CustomerAuthService customerAuth, CustomerAccountRepository accounts) {
        this.customerAuth = customerAuth;
        this.accounts = accounts;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public CustomerSessionView register(@Valid @RequestBody CustomerRegistrationRequest request,
                                        HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
        servletResponse.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        CustomerAccount account = customerAuth.register(request.name(), request.email(), request.password());
        return createSession(account, servletRequest);
    }

    @PostMapping("/login")
    public CustomerSessionView login(@Valid @RequestBody CustomerLoginRequest request,
                                     HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
        servletResponse.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        CustomerAccount account = customerAuth.authenticate(
                request.email(), request.password(), servletRequest.getRemoteAddr());
        return createSession(account, servletRequest);
    }

    @GetMapping("/session")
    public CustomerSessionView session(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        HttpSession session = request.getSession(false);
        CustomerAccount account = accountForSession(session);
        return CustomerSessionView.from(account,
                (String) session.getAttribute(CustomerSessionInterceptor.CSRF_ATTRIBUTE));
    }

    @GetMapping("/profile")
    public CustomerProfileView profile(HttpServletRequest request) {
        return CustomerProfileView.from(accountForSession(request.getSession(false)));
    }

    @PutMapping("/profile")
    @Transactional
    public CustomerProfileView updateProfile(@Valid @RequestBody CustomerProfileRequest request,
                                             HttpServletRequest servletRequest) {
        CustomerAccount account = accountForSession(servletRequest.getSession(false));
        account.updateProfile(request.name(), request.phone(), request.deliveryAddress(),
                request.city(), request.state(), request.postalCode(), request.country());
        return CustomerProfileView.from(accounts.save(account));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
    }

    private CustomerSessionView createSession(CustomerAccount account, HttpServletRequest request) {
        HttpSession currentSession = request.getSession(false);
        if (currentSession != null) currentSession.invalidate();
        HttpSession session = request.getSession(true);
        session.setAttribute(CustomerSessionInterceptor.ACCOUNT_ID_ATTRIBUTE, account.getId());
        String csrfToken = customerAuth.newCsrfToken();
        session.setAttribute(CustomerSessionInterceptor.CSRF_ATTRIBUTE, csrfToken);
        return CustomerSessionView.from(account, csrfToken);
    }

    private CustomerAccount accountForSession(HttpSession session) {
        if (session == null || !(session.getAttribute(CustomerSessionInterceptor.ACCOUNT_ID_ATTRIBUTE) instanceof Long accountId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Customer sign-in required.");
        }
        return accounts.findById(accountId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Customer sign-in required."));
    }

    public record CustomerRegistrationRequest(
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(min = 8, max = 1024) String password) {
    }

    public record CustomerLoginRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(max = 1024) String password) {
    }

    public record CustomerProfileRequest(
            @NotBlank @Size(max = 120) String name,
            @Pattern(regexp = "^$|^(\\+91[ -]?)?[6-9][0-9]{4}[ -]?[0-9]{5}$", message = "must be a valid 10-digit mobile number") String phone,
            @Size(max = 500) String deliveryAddress,
            @Size(max = 120) String city,
            @Size(max = 120) String state,
            @Pattern(regexp = "^$|^[1-9][0-9]{5}$", message = "must be a valid 6-digit PIN code") String postalCode,
            @Size(max = 80) String country) {
    }

    public record CustomerProfileView(String name, String email, String phone, String deliveryAddress,
                                      String city, String state, String postalCode, String country) {
        private static CustomerProfileView from(CustomerAccount account) {
            return new CustomerProfileView(account.getName(), account.getEmail(), account.getPhone(),
                    account.getDeliveryAddress(), account.getCity(), account.getState(),
                    account.getPostalCode(), account.getCountry());
        }
    }

    public record CustomerSessionView(String name, String email, String phone, String deliveryAddress,
                                      String city, String state, String postalCode, String country,
                                      String csrfToken) {
        private static CustomerSessionView from(CustomerAccount account, String csrfToken) {
            return new CustomerSessionView(account.getName(), account.getEmail(), account.getPhone(),
                    account.getDeliveryAddress(), account.getCity(), account.getState(),
                    account.getPostalCode(), account.getCountry(), csrfToken);
        }
    }
}
