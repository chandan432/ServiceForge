package com.serviceforge.dto;

import java.util.List;

public record ReservePartsRequest(String requestId, Long jobId, List<ReservePartItem> items,
                                  String user, String notes) {}
