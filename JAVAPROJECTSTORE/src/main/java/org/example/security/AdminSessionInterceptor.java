package org.example.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Component
public class AdminSessionInterceptor implements HandlerInterceptor {
    public static final String AUTHENTICATED_ATTRIBUTE = "uniqueSportsAdminAuthenticated";
    public static final String CSRF_ATTRIBUTE = "uniqueSportsAdminCsrf";
    private static final String CSRF_HEADER = "X-Admin-CSRF";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        HttpSession session = request.getSession(false);
        if (session == null || !Boolean.TRUE.equals(session.getAttribute(AUTHENTICATED_ATTRIBUTE))) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Admin sign-in required.");
            return false;
        }
        if (!"GET".equals(request.getMethod()) && !"HEAD".equals(request.getMethod())) {
            String expected = (String) session.getAttribute(CSRF_ATTRIBUTE);
            String actual = request.getHeader(CSRF_HEADER);
            if (expected == null || actual == null || !MessageDigest.isEqual(
                    expected.getBytes(StandardCharsets.US_ASCII), actual.getBytes(StandardCharsets.US_ASCII))) {
                writeError(response, HttpServletResponse.SC_FORBIDDEN, "Admin request verification failed.");
                return false;
            }
        }
        return true;
    }

    private static void writeError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"message\":\"" + message + "\"}");
    }
}
