package org.example.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.servlet.http.HttpServletResponse;
import org.example.security.AdminAuthService;
import org.example.security.AdminSessionInterceptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;

@RestController
@RequestMapping("/api/admin")
public class AdminAuthController {
    private final AdminAuthService adminAuth;

    public AdminAuthController(AdminAuthService adminAuth) {
        this.adminAuth = adminAuth;
    }

    @PostMapping("/login")
    public AdminSessionView login(@Valid @RequestBody AdminLoginRequest request, HttpServletRequest servletRequest,
                                  HttpServletResponse servletResponse) {
        servletResponse.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        adminAuth.authenticate(request.identifier(), request.password(), servletRequest.getRemoteAddr());
        HttpSession currentSession = servletRequest.getSession(false);
        if (currentSession != null) {
            currentSession.invalidate();
        }
        HttpSession session = servletRequest.getSession(true);
        session.setAttribute(AdminSessionInterceptor.AUTHENTICATED_ATTRIBUTE, true);
        String csrfToken = adminAuth.newCsrfToken();
        session.setAttribute(AdminSessionInterceptor.CSRF_ATTRIBUTE, csrfToken);
        return new AdminSessionView(csrfToken);
    }

    @GetMapping("/session")
    public AdminSessionView session(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null || !Boolean.TRUE.equals(
                session.getAttribute(AdminSessionInterceptor.AUTHENTICATED_ATTRIBUTE))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Admin sign-in required.");
        }
        return new AdminSessionView((String) session.getAttribute(AdminSessionInterceptor.CSRF_ATTRIBUTE));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
    }

    public record AdminLoginRequest(
            @NotBlank @Size(max = 320) String identifier,
            @NotBlank @Size(max = 1024) String password) {
    }

    public record AdminSessionView(String csrfToken) {
    }
}
