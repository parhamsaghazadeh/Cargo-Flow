package com.cargoflow.rideservice.service;

import com.cargoflow.rideservice.client.OrderClient;
import com.cargoflow.rideservice.client.TruckClient;
import com.cargoflow.rideservice.client.UserClient;
import com.cargoflow.rideservice.dto.CargoOrderResponse;
import com.cargoflow.rideservice.dto.DriverResponse;
import com.cargoflow.rideservice.dto.TripRequest;
import com.cargoflow.rideservice.dto.TripResponse;
import com.cargoflow.rideservice.dto.TruckResponse;
import com.cargoflow.rideservice.entity.Trip;
import com.cargoflow.rideservice.enums.TripStatus;
import com.cargoflow.rideservice.exception.BusinessRuleViolationException;
import com.cargoflow.rideservice.exception.ResourceNotFoundException;
import com.cargoflow.rideservice.repository.TripRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class TripServiceImpl implements TripService {

    private final TripRepository tripRepository;
    private final OrderClient orderClient;
    private final TruckClient truckClient;
    private final UserClient userClient;

    public TripServiceImpl(TripRepository tripRepository,
                           OrderClient orderClient,
                           TruckClient truckClient,
                           UserClient userClient) {
        this.tripRepository = tripRepository;
        this.orderClient = orderClient;
        this.truckClient = truckClient;
        this.userClient = userClient;
    }

    @Override
    @Transactional
    public TripResponse create(TripRequest request) {
        Trip trip = new Trip(request.getCargoOrderId(), request.getTruckId(), request.getDriverId());
        Trip saved = tripRepository.save(trip);
        return mapToResponse(saved);
    }

    @Override
    @Transactional
    public TripResponse createWithMatching(Long cargoOrderId) {
        CargoOrderResponse order = orderClient.getCargoOrderById(cargoOrderId);
        if (order == null) {
            throw new ResourceNotFoundException("CargoOrder not found with id: " + cargoOrderId);
        }

        List<TruckResponse> trucks = truckClient.findAvailableWithCapacity(order.getCargoWeight());
        TruckResponse selectedTruck = trucks.stream()
                .filter(truck -> "AVAILABLE".equals(truck.getStatus()))
                .filter(truck -> truck.getCapacity() >= order.getCargoWeight())
                .filter(truck -> {
                    if (Boolean.TRUE.equals(order.getRefrigeratedRequired())) {
                        return Boolean.TRUE.equals(truck.getRefrigerated());
                    }
                    return true;
                })
                .findFirst()
                .orElseThrow(() -> new BusinessRuleViolationException("No suitable truck found for cargo order"));

        DriverResponse selectedDriver = userClient.getAllDrivers().stream()
                .filter(driver -> "AVAILABLE".equals(driver.getStatus()))
                .findFirst()
                .orElseThrow(() -> new BusinessRuleViolationException("No available driver found"));

        truckClient.updateStatus(selectedTruck.getId(), "BUSY");
        userClient.updateDriverStatus(selectedDriver.getId(), "BUSY");
        orderClient.updateOrderStatus(cargoOrderId, "ASSIGNED");

        Trip trip = new Trip(cargoOrderId, selectedTruck.getId(), selectedDriver.getId());
        Trip saved = tripRepository.save(trip);
        return mapToResponse(saved);
    }

    @Override
    public TripResponse getById(Long id) {
        Trip trip = tripRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found with id: " + id));
        return mapToResponse(trip);
    }

    @Override
    public List<TripResponse> getAll() {
        return tripRepository.findAll().stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public TripResponse updateStatus(Long id, TripStatus status) {
        Trip trip = tripRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found with id: " + id));
        trip.setStatus(status);
        Trip saved = tripRepository.save(trip);
        return mapToResponse(saved);
    }

    @Override
    @Transactional
    public TripResponse completeTrip(Long id) {
        Trip trip = tripRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found with id: " + id));
        trip.setStatus(TripStatus.COMPLETED);
        trip.setCompletedAt(LocalDateTime.now());
        Trip saved = tripRepository.save(trip);
        return mapToResponse(saved);
    }

    @Override
    public List<TripResponse> getByDriverId(Long driverId) {
        return tripRepository.findByDriverId(driverId).stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<TripResponse> getByCargoOrderId(Long cargoOrderId) {
        return tripRepository.findByCargoOrderId(cargoOrderId).stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public void delete(Long id) {
        if (!tripRepository.existsById(id)) {
            throw new ResourceNotFoundException("Trip not found with id: " + id);
        }
        tripRepository.deleteById(id);
    }

    private TripResponse mapToResponse(Trip trip) {
        return new TripResponse(
                trip.getId(),
                trip.getCargoOrderId(),
                trip.getTruckId(),
                trip.getDriverId(),
                trip.getStatus(),
                trip.getStartedAt(),
                trip.getCompletedAt(),
                trip.getCreatedAt()
        );
    }
}