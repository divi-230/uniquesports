package org.example.security;

import org.springframework.beans.factory.annotation.Value;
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
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AdminAuthService {
    private static final int PASSWORD_ITERATIONS_MIN = 600_000;
    private static final int PASSWORD_ITERATIONS_MAX = 1_000_000;
    private static final long LOGIN_WINDOW_MILLIS = 15 * 60 * 1000L;
    private static final int MAX_LOGIN_FAILURES = 5;

    private final Set<String> adminEmails;
    private final Set<String> adminPhones;
    private final PasswordVerifier passwordVerifier;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ConcurrentHashMap<String, LoginWindow> loginWindows = new ConcurrentHashMap<>();

    public AdminAuthService(
            @Value("${store.admin.emails:}") String adminEmails,
            @Value("${store.admin.phones:}") String adminPhones,
            @Value("${store.admin.password-hash:}") String passwordHash) {
        this.adminEmails = parseEmails(adminEmails);
        this.adminPhones = parsePhones(adminPhones);
        boolean anySetting = !this.adminEmails.isEmpty() || !this.adminPhones.isEmpty()
                || !passwordHash.isBlank();
        if (!anySetting) {
            this.passwordVerifier = null;
            return;
        }
        if ((this.adminEmails.isEmpty() && this.adminPhones.isEmpty())
                || passwordHash.isBlank()) {
            throw new IllegalStateException("Configure an admin email or phone and password hash together.");
        }
        this.passwordVerifier = PasswordVerifier.parse(passwordHash);
    }

    public void authenticate(String identifier, String password, String remoteAddress) {
        if (passwordVerifier == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Admin sign-in is not configured on this server.");
        }
        String remoteKey = remoteAddress == null ? "unknown" : remoteAddress;
        if (isRateLimited(remoteKey)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many sign-in attempts. Try again in 15 minutes.");
        }
        boolean passwordMatches = passwordVerifier.matches(password);
        boolean validCredentials = identifierMatches(identifier) & passwordMatches;
        if (!validCredentials) {
            recordFailure(remoteKey);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "The email/phone or password is incorrect.");
        }
        loginWindows.remove(remoteKey);
    }

    public String newCsrfToken() {
        byte[] token = new byte[32];
        secureRandom.nextBytes(token);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(token);
    }

    private boolean identifierMatches(String identifier) {
        String value = identifier == null ? "" : identifier.trim();
        return adminEmails.contains(value.toLowerCase(Locale.ROOT))
                || adminPhones.contains(normalizePhone(value));
    }

    private static Set<String> parseEmails(String emails) {
        return Arrays.stream(emails.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(value -> value.toLowerCase(Locale.ROOT))
                .collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    private static Set<String> parsePhones(String phones) {
        return Arrays.stream(phones.split(","))
                .map(AdminAuthService::normalizePhone)
                .filter(value -> !value.isEmpty())
                .collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    private static String normalizePhone(String phone) {
        return phone == null ? "" : phone.replaceAll("\\D", "");
    }

    private boolean isRateLimited(String remoteAddress) {
        synchronized (loginWindows) {
            LoginWindow window = loginWindows.get(remoteAddress);
            if (window == null) {
                return false;
            }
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

    private static final class PasswordVerifier {
        private final int iterations;
        private final byte[] salt;
        private final byte[] expectedHash;

        private PasswordVerifier(int iterations, byte[] salt, byte[] expectedHash) {
            this.iterations = iterations;
            this.salt = salt;
            this.expectedHash = expectedHash;
        }

        private static PasswordVerifier parse(String encoded) {
            String[] parts = encoded.split("\\$", -1);
            if (parts.length != 4 || !"pbkdf2".equals(parts[0])) {
                throw new IllegalStateException("Admin password hash must use pbkdf2$iterations$salt$hash format.");
            }
            try {
                int iterations = Integer.parseInt(parts[1]);
                byte[] salt = Base64.getDecoder().decode(parts[2]);
                byte[] hash = Base64.getDecoder().decode(parts[3]);
                if (iterations < PASSWORD_ITERATIONS_MIN || iterations > PASSWORD_ITERATIONS_MAX
                        || salt.length < 16 || hash.length < 32) {
                    throw new IllegalStateException("Admin password hash parameters are too weak or invalid.");
                }
                return new PasswordVerifier(iterations, salt, hash);
            } catch (IllegalArgumentException exception) {
                throw new IllegalStateException("Admin password hash is malformed.", exception);
            }
        }

        private boolean matches(String password) {
            char[] passwordChars = password.toCharArray();
            PBEKeySpec spec = new PBEKeySpec(passwordChars, salt, iterations, expectedHash.length * 8);
            try {
                byte[] actual = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                        .generateSecret(spec).getEncoded();
                return MessageDigest.isEqual(expectedHash, actual);
            } catch (GeneralSecurityException exception) {
                throw new IllegalStateException("Password verification is unavailable.", exception);
            } finally {
                spec.clearPassword();
                Arrays.fill(passwordChars, '\0');
            }
        }
    }
}
