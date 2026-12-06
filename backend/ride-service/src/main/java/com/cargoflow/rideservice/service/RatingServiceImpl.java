package com.cargoflow.rideservice.service;

import com.cargoflow.rideservice.dto.RatingRequest;
import com.cargoflow.rideservice.dto.RatingResponse;
import com.cargoflow.rideservice.entity.Rating;
import com.cargoflow.rideservice.exception.ResourceNotFoundException;
import com.cargoflow.rideservice.repository.RatingRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class RatingServiceImpl implements RatingService {

    private final RatingRepository ratingRepository;

    public RatingServiceImpl(RatingRepository ratingRepository) {
        this.ratingRepository = ratingRepository;
    }

    @Override
    @Transactional
    public RatingResponse create(RatingRequest request) {
        Rating rating = new Rating(
                request.getTripId(),
                request.getCustomerId(),
                request.getDriverId(),
                request.getScore(),
                request.getComment()
        );
        Rating saved = ratingRepository.save(rating);
        return mapToResponse(saved);
    }

    @Override
    public RatingResponse getById(Long id) {
        Rating rating = ratingRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Rating not found with id: " + id));
        return mapToResponse(rating);
    }

    @Override
    public List<RatingResponse> getAll() {
        return ratingRepository.findAll().stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<RatingResponse> getByDriverId(Long driverId) {
        return ratingRepository.findByDriverId(driverId).stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<RatingResponse> getByTripId(Long tripId) {
        return ratingRepository.findByTripId(tripId).stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<RatingResponse> getByCustomerId(Long customerId) {
        return ratingRepository.findByCustomerId(customerId).stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public void delete(Long id) {
        if (!ratingRepository.existsById(id)) {
            throw new ResourceNotFoundException("Rating not found with id: " + id);
        }
        ratingRepository.deleteById(id);
    }

    private RatingResponse mapToResponse(Rating rating) {
        return new RatingResponse(
                rating.getId(),
                rating.getTripId(),
                rating.getCustomerId(),
                rating.getDriverId(),
                rating.getScore(),
                rating.getComment(),
                rating.getCreatedAt()
        );
    }
}