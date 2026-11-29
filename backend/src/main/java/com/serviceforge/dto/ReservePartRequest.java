package com.serviceforge.dto;

public record ReservePartRequest(String requestId, Long jobId, String sku, Integer quantity,
                                 String user, String notes) {}
