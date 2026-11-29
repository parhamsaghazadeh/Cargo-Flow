package com.cargoflow.rideservice.client;

import com.cargoflow.rideservice.dto.CargoOrderResponse;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@Component
public class OrderClient {

    private final RestClient restClient;

    public OrderClient(@Qualifier("orderServiceRestClient") RestClient orderServiceRestClient) {
        this.restClient = orderServiceRestClient;
    }

    public CargoOrderResponse getCargoOrderById(Long cargoOrderId) {
        try {
            return restClient.get()
                    .uri("/api/v1/cargo-orders/{id}", cargoOrderId)
                    .retrieve()
                    .body(CargoOrderResponse.class);
        } catch (RestClientResponseException e) {
            if (e.getStatusCode() == HttpStatus.NOT_FOUND) {
                return null;
            }
            throw new RuntimeException("Failed to call order-service: " + e.getMessage(), e);
        }
    }

    public void updateOrderStatus(Long cargoOrderId, String status) {
        try {
            restClient.patch()
                    .uri(uriBuilder -> uriBuilder.path("/api/v1/cargo-orders/{id}/status")
                            .queryParam("status", status)
                            .build(cargoOrderId))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            throw new RuntimeException("Failed to update order status: " + e.getMessage(), e);
        }
    }
}