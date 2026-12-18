package org.example.repository;

import jakarta.persistence.LockModeType;
import org.example.model.StoreOrder;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface StoreOrderRepository extends JpaRepository<StoreOrder, Long> {
    boolean existsByCustomerEmailIgnoreCaseAndStatusNot(String customerEmail, String status);

    List<StoreOrder> findAllByCustomerAccount_IdOrderByCreatedAtDesc(Long customerAccountId);

    Optional<StoreOrder> findByIdAndCustomerAccount_Id(Long id, Long customerAccountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from StoreOrder o where o.id = :id and o.customerAccount.id = :customerAccountId")
    Optional<StoreOrder> findByIdAndCustomerAccountIdForUpdate(
            @Param("id") Long id, @Param("customerAccountId") Long customerAccountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from StoreOrder o where o.id = :id")
    Optional<StoreOrder> findByIdForUpdate(@Param("id") Long id);
}
