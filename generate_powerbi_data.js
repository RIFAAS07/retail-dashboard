const fs = require('fs');
const path = require('path');

const outputDir = path.join(__dirname, 'PowerBI_Retail_Dataset');
if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

// Helper to escape CSV fields
function escapeCsv(field) {
    if (typeof field === 'string' && field.includes(',')) {
        return `"${field}"`;
    }
    return field;
}

// 1. Dim_Region
const regions = [
    [1, "North America", "USA", "John Doe"],
    [2, "North America", "Canada", "Jane Smith"],
    [3, "EMEA", "UK", "Alice Johnson"],
    [4, "EMEA", "Germany", "Bob Brown"],
    [5, "APAC", "Australia", "Charlie Davis"]
];
fs.writeFileSync(path.join(outputDir, 'Dim_Region.csv'), 
    ['RegionKey,RegionName,Country,SalesManager'].concat(regions.map(r => r.join(','))).join('\n')
);

// 2. Dim_Product
const categories = {
    "Electronics": [["Laptop", 800, 1200], ["Smartphone", 400, 800], ["Tablet", 200, 450], ["Monitor", 150, 300]],
    "Clothing": [["T-Shirt", 10, 25], ["Jeans", 25, 60], ["Jacket", 50, 120], ["Sneakers", 40, 90]],
    "Home & Garden": [["Coffee Maker", 30, 80], ["Blender", 25, 60], ["Vacuum Cleaner", 80, 200]]
};

const products = [];
let productKey = 1;
for (const [cat, items] of Object.entries(categories)) {
    for (const [item, cost, price] of items) {
        for (const brand of ["BrandA", "BrandB", "BrandC"]) {
            products.push([productKey, `PRD${String(productKey).padStart(4, '0')}`, `${brand} ${item}`, cat, item, brand, cost, price]);
            productKey++;
        }
    }
}
fs.writeFileSync(path.join(outputDir, 'Dim_Product.csv'), 
    ['ProductKey,ProductID,ProductName,Category,SubCategory,Brand,StandardCost,ListPrice'].concat(products.map(p => p.map(escapeCsv).join(','))).join('\n')
);

// 3. Dim_Customer
const customers = [];
const segments = ["Consumer", "Corporate", "Home Office"];
const cities = ["New York", "Los Angeles", "London", "Berlin", "Sydney", "Toronto"];
for (let i = 1; i <= 201; i++) {
    customers.push([i, `CUST${String(i).padStart(4, '0')}`, `Customer ${i}`, segments[Math.floor(Math.random() * segments.length)], cities[Math.floor(Math.random() * cities.length)]]);
}
fs.writeFileSync(path.join(outputDir, 'Dim_Customer.csv'), 
    ['CustomerKey,CustomerID,CustomerFullName,Segment,City'].concat(customers.map(c => c.join(','))).join('\n')
);

// 4. Dim_Date
const start_date = new Date(2022, 0, 1);
const end_date = new Date(2024, 11, 31);
const dates = [];
let curr_date = new Date(start_date);
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

while (curr_date <= end_date) {
    const year = curr_date.getFullYear();
    const month = curr_date.getMonth() + 1;
    const dateStr = curr_date.getDate();
    const dateKey = parseInt(`${year}${String(month).padStart(2, '0')}${String(dateStr).padStart(2, '0')}`);
    const quarter = Math.floor((month - 1) / 3) + 1;
    
    dates.push([
        dateKey,
        `${year}-${String(month).padStart(2, '0')}-${String(dateStr).padStart(2, '0')}`,
        year,
        quarter,
        month,
        monthNames[month - 1],
        dayNames[curr_date.getDay()]
    ]);
    curr_date.setDate(curr_date.getDate() + 1);
}
fs.writeFileSync(path.join(outputDir, 'Dim_Date.csv'), 
    ['DateKey,Date,Year,Quarter,MonthNo,MonthName,DayOfWeek'].concat(dates.map(d => d.join(','))).join('\n')
);

// 5. Fact_Sales
const sales = [];
let salesKey = 1;
for (let i = 0; i < 5000; i++) {
    const dateInfo = dates[Math.floor(Math.random() * dates.length)];
    const dateKey = dateInfo[0];
    
    const product = products[Math.floor(Math.random() * products.length)];
    const prodKey = product[0];
    const cost = product[6];
    const price = product[7];
    
    const custKey = customers[Math.floor(Math.random() * customers.length)][0];
    const regionKey = regions[Math.floor(Math.random() * regions.length)][0];
    
    const qty = Math.floor(Math.random() * 5) + 1;
    const discounts = [0, 0, 0, 0.05, 0.1, 0.15];
    const discountPct = discounts[Math.floor(Math.random() * discounts.length)];
    
    const discountAmt = Math.round((price * qty * discountPct) * 100) / 100;
    const salesAmount = Math.round(((price * qty) - discountAmt) * 100) / 100;
    const totalCost = Math.round((cost * qty) * 100) / 100;
    const profit = Math.round((salesAmount - totalCost) * 100) / 100;
    
    sales.push([salesKey, dateKey, prodKey, custKey, regionKey, qty, price, discountAmt, totalCost, salesAmount, profit]);
    salesKey++;
}
fs.writeFileSync(path.join(outputDir, 'Fact_Sales.csv'), 
    ['SalesKey,DateKey,ProductKey,CustomerKey,RegionKey,OrderQuantity,UnitPrice,DiscountAmount,TotalCost,SalesAmount,ProfitAmount'].concat(sales.map(s => s.join(','))).join('\n')
);

console.log(`Dataset generated successfully in ${outputDir}`);
