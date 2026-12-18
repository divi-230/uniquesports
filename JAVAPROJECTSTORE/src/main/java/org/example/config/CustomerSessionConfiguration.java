package org.example.config;

import org.example.security.CustomerSessionInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CustomerSessionConfiguration implements WebMvcConfigurer {
    private final CustomerSessionInterceptor customerSessionInterceptor;

    public CustomerSessionConfiguration(CustomerSessionInterceptor customerSessionInterceptor) {
        this.customerSessionInterceptor = customerSessionInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(customerSessionInterceptor)
                .addPathPatterns("/api/orders", "/api/orders/**", "/api/customer/logout", "/api/customer/profile");
    }
}
