package com.cargoflow.rideservice.service;

import com.cargoflow.rideservice.dto.TripRequest;
import com.cargoflow.rideservice.dto.TripResponse;
import com.cargoflow.rideservice.enums.TripStatus;
import java.util.List;

public interface TripService {
    TripResponse create(TripRequest request);
    TripResponse createWithMatching(Long cargoOrderId);
    TripResponse getById(Long id);
    List<TripResponse> getAll();
    TripResponse updateStatus(Long id, TripStatus status);
    TripResponse completeTrip(Long id);
    List<TripResponse> getByDriverId(Long driverId);
    List<TripResponse> getByCargoOrderId(Long cargoOrderId);
    void delete(Long id);
}