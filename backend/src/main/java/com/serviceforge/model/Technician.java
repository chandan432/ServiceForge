package com.serviceforge.model;

import java.util.List;

public class Technician {

    private final Long id;
    private String name;
    private String region;
    private final List<String> skills;

    public Technician(Long id, String name, String region) {
        this(id, name, region, List.of());
    }

    public Technician(Long id, String name, String region, List<String> skills) {
        this.id = id;
        this.name = name;
        this.region = region;
        this.skills = List.copyOf(skills);
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getRegion() {
        return region;
    }

    public void setRegion(String region) {
        this.region = region;
    }

    public List<String> getSkills() {
        return skills;
    }
}
