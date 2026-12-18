package org.example.security;

import org.example.model.CustomerAccount;
import org.example.repository.CustomerAccountRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class CustomerAuthService {
    private static final int PASSWORD_ITERATIONS = 600_000;
    private static final long LOGIN_WINDOW_MILLIS = 15 * 60 * 1000L;
    private static final int MAX_LOGIN_FAILURES = 5;

    private final CustomerAccountRepository accounts;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ConcurrentHashMap<String, LoginWindow> loginWindows = new ConcurrentHashMap<>();

    public CustomerAuthService(CustomerAccountRepository accounts) {
        this.accounts = accounts;
    }

    public CustomerAccount register(String name, String email, String password) {
        String normalizedEmail = normalizeEmail(email);
        if (accounts.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        CustomerAccount account = new CustomerAccount(normalizedEmail, name.trim(), hashPassword(password));
        try {
            return accounts.saveAndFlush(account);
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "An account with this email already exists.", exception);
        }
    }

    public CustomerAccount authenticate(String email, String password, String remoteAddress) {
        String remoteKey = remoteAddress == null ? "unknown" : remoteAddress;
        if (isRateLimited(remoteKey)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many sign-in attempts. Try again in 15 minutes.");
        }
        String normalizedEmail = normalizeEmail(email);
        CustomerAccount account = accounts.findByEmailIgnoreCase(normalizedEmail).orElse(null);
        String hash = account == null ? dummyPasswordHash() : account.getPasswordHash();
        boolean passwordMatches = matches(password, hash);
        if (account == null || !passwordMatches) {
            recordFailure(remoteKey);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "The email or password is incorrect.");
        }
        loginWindows.remove(remoteKey);
        return account;
    }

    public String newCsrfToken() {
        byte[] token = new byte[32];
        secureRandom.nextBytes(token);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(token);
    }

    private String hashPassword(String password) {
        byte[] salt = new byte[16];
        secureRandom.nextBytes(salt);
        byte[] hash = derive(password, salt, PASSWORD_ITERATIONS);
        return "pbkdf2$" + PASSWORD_ITERATIONS + "$" + Base64.getEncoder().encodeToString(salt)
                + "$" + Base64.getEncoder().encodeToString(hash);
    }

    private boolean matches(String password, String encoded) {
        String[] parts = encoded.split("\\$", -1);
        if (parts.length != 4 || !"pbkdf2".equals(parts[0])) {
            throw new IllegalStateException("Customer password hash is malformed.");
        }
        try {
            int iterations = Integer.parseInt(parts[1]);
            byte[] salt = Base64.getDecoder().decode(parts[2]);
            byte[] expected = Base64.getDecoder().decode(parts[3]);
            if (iterations < PASSWORD_ITERATIONS || iterations > 1_000_000
                    || salt.length < 16 || expected.length < 32) {
                throw new IllegalStateException("Customer password hash parameters are invalid.");
            }
            return MessageDigest.isEqual(expected, derive(password, salt, iterations));
        } catch (IllegalArgumentException exception) {
            throw new IllegalStateException("Customer password hash is malformed.", exception);
        }
    }

    private String dummyPasswordHash() {
        return "pbkdf2$600000$" + Base64.getEncoder().encodeToString(new byte[16])
                + "$" + Base64.getEncoder().encodeToString(new byte[32]);
    }

    private static byte[] derive(String password, byte[] salt, int iterations) {
        char[] passwordChars = password.toCharArray();
        PBEKeySpec spec = new PBEKeySpec(passwordChars, salt, iterations, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Password verification is unavailable.", exception);
        } finally {
            spec.clearPassword();
            Arrays.fill(passwordChars, '\0');
        }
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private boolean isRateLimited(String remoteAddress) {
        synchronized (loginWindows) {
            LoginWindow window = loginWindows.get(remoteAddress);
            if (window == null) return false;
            if (System.currentTimeMillis() - window.startedAt >= LOGIN_WINDOW_MILLIS) {
                loginWindows.remove(remoteAddress);
                return false;
            }
            return window.failures >= MAX_LOGIN_FAILURES;
        }
    }

    private void recordFailure(String remoteAddress) {
        synchronized (loginWindows) {
            long now = System.currentTimeMillis();
            LoginWindow window = loginWindows.get(remoteAddress);
            if (window == null || now - window.startedAt >= LOGIN_WINDOW_MILLIS) {
                loginWindows.put(remoteAddress, new LoginWindow(now, 1));
            } else {
                window.failures++;
            }
        }
    }

    private static final class LoginWindow {
        private final long startedAt;
        private int failures;

        private LoginWindow(long startedAt, int failures) {
            this.startedAt = startedAt;
            this.failures = failures;
        }
    }
}
