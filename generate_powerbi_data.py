import csv
import random
from datetime import datetime, timedelta
import os

# Create directory
output_dir = "PowerBI_Retail_Dataset"
os.makedirs(output_dir, exist_ok=True)

# 1. Dim_Region
regions = [
    (1, "North America", "USA", "John Doe"),
    (2, "North America", "Canada", "Jane Smith"),
    (3, "EMEA", "UK", "Alice Johnson"),
    (4, "EMEA", "Germany", "Bob Brown"),
    (5, "APAC", "Australia", "Charlie Davis")
]
with open(f"{output_dir}/Dim_Region.csv", "w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["RegionKey", "RegionName", "Country", "SalesManager"])
    writer.writerows(regions)

# 2. Dim_Product
categories = {
    "Electronics": [("Laptop", 800, 1200), ("Smartphone", 400, 800), ("Tablet", 200, 450), ("Monitor", 150, 300)],
    "Clothing": [("T-Shirt", 10, 25), ("Jeans", 25, 60), ("Jacket", 50, 120), ("Sneakers", 40, 90)],
    "Home & Garden": [("Coffee Maker", 30, 80), ("Blender", 25, 60), ("Vacuum Cleaner", 80, 200)]
}

products = []
product_key = 1
for cat, items in categories.items():
    for item, cost, price in items:
        # Generate a few variants
        for brand in ["BrandA", "BrandB", "BrandC"]:
            products.append((product_key, f"PRD{product_key:04d}", f"{brand} {item}", cat, item, brand, cost, price))
            product_key += 1

with open(f"{output_dir}/Dim_Product.csv", "w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["ProductKey", "ProductID", "ProductName", "Category", "SubCategory", "Brand", "StandardCost", "ListPrice"])
    writer.writerows(products)

# 3. Dim_Customer
customers = []
segments = ["Consumer", "Corporate", "Home Office"]
cities = ["New York", "Los Angeles", "London", "Berlin", "Sydney", "Toronto"]
for i in range(1, 201):
    customers.append((i, f"CUST{i:04d}", f"Customer {i}", random.choice(segments), random.choice(cities)))

with open(f"{output_dir}/Dim_Customer.csv", "w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["CustomerKey", "CustomerID", "CustomerFullName", "Segment", "City"])
    writer.writerows(customers)

# 4. Dim_Date
start_date = datetime(2022, 1, 1)
end_date = datetime(2024, 12, 31)
dates = []
curr_date = start_date
while curr_date <= end_date:
    date_key = int(curr_date.strftime("%Y%m%d"))
    dates.append((
        date_key,
        curr_date.strftime("%Y-%m-%d"),
        curr_date.year,
        (curr_date.month - 1) // 3 + 1,
        curr_date.month,
        curr_date.strftime("%B"),
        curr_date.strftime("%A")
    ))
    curr_date += timedelta(days=1)

with open(f"{output_dir}/Dim_Date.csv", "w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["DateKey", "Date", "Year", "Quarter", "MonthNo", "MonthName", "DayOfWeek"])
    writer.writerows(dates)

# 5. Fact_Sales
sales = []
sales_key = 1

for _ in range(5000): # 5000 transactions
    date_info = random.choice(dates)
    date_key = date_info[0]
    
    product = random.choice(products)
    prod_key = product[0]
    cost = product[6]
    price = product[7]
    
    cust_key = random.choice(customers)[0]
    region_key = random.choice(regions)[0]
    
    qty = random.randint(1, 5)
    discount = round(price * qty * random.choice([0, 0, 0, 0.05, 0.1, 0.15]), 2)
    sales_amount = round((price * qty) - discount, 2)
    total_cost = round(cost * qty, 2)
    profit = round(sales_amount - total_cost, 2)
    
    sales.append((sales_key, date_key, prod_key, cust_key, region_key, qty, price, discount, total_cost, sales_amount, profit))
    sales_key += 1

with open(f"{output_dir}/Fact_Sales.csv", "w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["SalesKey", "DateKey", "ProductKey", "CustomerKey", "RegionKey", "OrderQuantity", "UnitPrice", "DiscountAmount", "TotalCost", "SalesAmount", "ProfitAmount"])
    writer.writerows(sales)

print(f"Dataset generated successfully in {os.path.abspath(output_dir)}")
