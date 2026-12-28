package com.cargoflow.orderservice.entity;

import com.cargoflow.orderservice.enums.CargoOrderStatus;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.LocalDateTime;

@Entity
@Table(name = "cargo_orders")
public class CargoOrder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotNull
    @Positive
    @Column(nullable = false, name = "customer_id")
    private Long customerId;

    @NotNull
    @OneToOne(cascade = CascadeType.ALL, fetch = FetchType.EAGER, orphanRemoval = true)
    @JoinColumn(name = "origin_id", referencedColumnName = "id")
    private Location originLocation;

    @NotNull
    @OneToOne(cascade = CascadeType.ALL, fetch = FetchType.EAGER, orphanRemoval = true)
    @JoinColumn(name = "destination_id", referencedColumnName = "id")
    private Location destinationLocation;

    @NotBlank
    @Column(nullable = false)
    private String cargoType;

    @NotNull
    @Positive
    @Column(nullable = false)
    private Integer cargoWeight;

    @NotNull
    @Column(nullable = false)
    private Boolean refrigeratedRequired = false;

    /** Driver who won the race-safe acceptance; null until assigned. */
    @Column(name = "driver_id")
    private Long driverId;

    @NotNull
    @Enumerated(EnumType.STRING)
    // length(32) documents the intent; the live MySQL column is a legacy ENUM that
    // ddl-auto=update never widens — see LegacySchemaCleanup.widenLegacyEnumColumns
    // which converts it to VARCHAR(32) at startup (ALTER TABLE ... MODIFY is a
    // metadata-only INSTANT change in MySQL 8).
    @Column(nullable = false, length = 32)
    // Lifecycle: created AVAILABLE (not marketplace-visible) → dispatch moves to
    // PENDING_DRIVER_CONFIRMATION (marketplace-visible) → accept moves to ASSIGNED.
    private CargoOrderStatus status = CargoOrderStatus.AVAILABLE;

    @NotNull
    @Column(nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public CargoOrder() {}

    public CargoOrder(Long customerId, Location originLocation, Location destinationLocation,
                      String cargoType, Integer cargoWeight, Boolean refrigeratedRequired) {
        this.customerId = customerId;
        this.originLocation = originLocation;
        this.destinationLocation = destinationLocation;
        this.cargoType = cargoType;
        this.cargoWeight = cargoWeight;
        this.refrigeratedRequired = refrigeratedRequired;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getDriverId() { return driverId; }
    public void setDriverId(Long driverId) { this.driverId = driverId; }
    public Long getCustomerId() { return customerId; }
    public void setCustomerId(Long customerId) { this.customerId = customerId; }
    public Location getOriginLocation() { return originLocation; }
    public void setOriginLocation(Location originLocation) { this.originLocation = originLocation; }
    public Location getDestinationLocation() { return destinationLocation; }
    public void setDestinationLocation(Location destinationLocation) { this.destinationLocation = destinationLocation; }
    public String getCargoType() { return cargoType; }
    public void setCargoType(String cargoType) { this.cargoType = cargoType; }
    public Integer getCargoWeight() { return cargoWeight; }
    public void setCargoWeight(Integer cargoWeight) { this.cargoWeight = cargoWeight; }
    public Boolean getRefrigeratedRequired() { return refrigeratedRequired; }
    public void setRefrigeratedRequired(Boolean refrigeratedRequired) { this.refrigeratedRequired = refrigeratedRequired; }
    public CargoOrderStatus getStatus() { return status; }
    public void setStatus(CargoOrderStatus status) { this.status = status; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}