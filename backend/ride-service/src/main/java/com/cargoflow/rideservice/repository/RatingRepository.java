package com.cargoflow.rideservice.repository;

import com.cargoflow.rideservice.entity.Rating;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RatingRepository extends JpaRepository<Rating, Long> {
    List<Rating> findByDriverId(Long driverId);
    List<Rating> findByTripId(Long tripId);
    List<Rating> findByCustomerId(Long customerId);
}