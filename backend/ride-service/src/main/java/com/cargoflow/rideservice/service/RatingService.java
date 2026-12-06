package com.cargoflow.rideservice.service;

import com.cargoflow.rideservice.dto.RatingRequest;
import com.cargoflow.rideservice.dto.RatingResponse;
import java.util.List;

public interface RatingService {
    RatingResponse create(RatingRequest request);
    RatingResponse getById(Long id);
    List<RatingResponse> getAll();
    List<RatingResponse> getByDriverId(Long driverId);
    List<RatingResponse> getByTripId(Long tripId);
    List<RatingResponse> getByCustomerId(Long customerId);
    void delete(Long id);
}